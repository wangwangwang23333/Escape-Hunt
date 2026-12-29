"""Build both portable ZIPs on macOS with Xcode CLT, Python 3 + Pillow, Go 1.21+."""
import argparse
import hashlib
import os
import plistlib
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent
APP_NAME = '客厅主持台'
VERSION = '24.24.0'
# Pinned to the official Node.js distribution SHASUMS256.txt for this version.
HASH = {
    'darwin-arm64.tar.gz': 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
    'darwin-x64.tar.gz': '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
    'win-x64.zip': '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
}


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def runtime(cache, suffix, dest):
    src = cache / ('node-v' + VERSION + '-' + suffix)
    if hashlib.sha256(src.read_bytes()).hexdigest() != HASH[suffix]:
        raise ValueError('运行时文件未通过校验 ' + src.name)
    dest.mkdir(parents=True, exist_ok=True)
    if suffix.endswith('.zip'):
        with zipfile.ZipFile(src) as archive:
            for name in ('node.exe', 'LICENSE'):
                (dest / name).write_bytes(archive.read(src.stem + '/' + name))
    else:
        with tarfile.open(src, 'r:gz') as archive:
            for name in ('bin/node', 'LICENSE'):
                with archive.extractfile(src.name[:-7] + '/' + name) as file:
                    with (dest / Path(name).name).open('wb') as out:
                        shutil.copyfileobj(file, out)
        (dest / 'node').chmod(0o755)


def game(dest):
    # Never distribute a working directory or any game state.
    files = ['server.cjs', 'vendor/LICENSE.txt', 'vendor/qrcode.js', 'desktop/boot.cjs']
    files.extend(p.relative_to(SOURCE) for p in (SOURCE / 'server').glob('*.cjs'))
    ws = SOURCE / 'vendor' / 'ws'
    files.extend(['vendor/ws/index.js', 'vendor/ws/LICENSE', 'vendor/ws/package.json'])
    files.extend(p.relative_to(SOURCE) for p in (ws / 'lib').glob('*.js'))
    public = SOURCE / 'public'
    allowed = {'.css','.html','.js','.mjs','.png','.svg','.txt','.wav','.mp3','.webp','.woff2'}
    files.extend(p.relative_to(SOURCE) for p in public.rglob('*') if p.suffix in allowed and p.name != 'night-lift-live.wav')
    for name in files:
        src = SOURCE / name
        if src.is_symlink() or not src.is_file() or src.resolve() != src:
            raise ValueError(src)
        (dest / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest / name)


def package(folder, dest, version, **fields):
    readme = (HERE / '先读我.txt').read_text(encoding='utf8').format(
        app_name=APP_NAME, version=f'  v{version}' if version else '', **fields)
    (folder / '先读我.txt').write_text(readme.replace('\n','\r\n'), encoding='utf-8-sig')
    path = folder.parent / (folder.name + '.zip')
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=8) as archive:
        for f in sorted(folder.rglob('*')):
            if f.is_file():
                archive.write(f, f.relative_to(folder.parent))
    with zipfile.ZipFile(path) as archive:
        if archive.testzip() is not None:
            raise ValueError('压缩包损坏')
    path.replace(dest / path.name)
    print(dest / path.name, flush=True)


def lan_cert(output, system, arch):
    # Older Go internal linkers omit the Mach-O UUID required by recent macOS.
    darwin = system == 'darwin'
    flags = '-ldflags=-s -w' + (' -linkmode=external' if darwin else '')
    run('go', 'build', '-buildvcs=false', '-trimpath', flags, '-o', output, '.',
        cwd=HERE / 'lan-cert',
        env=dict(os.environ, GOOS=system, GOARCH=arch, CGO_ENABLED='1' if darwin else '0', GOWORK='off'))


def copy_go_license(directory):
    goroot = Path(subprocess.check_output(['go', 'env', 'GOROOT'], text=True).strip())
    license_dir = goroot if (goroot / 'LICENSE').is_file() else goroot.parent
    shutil.copyfile(license_dir / 'LICENSE', directory / 'LICENSE-Go.txt')


def windows(work, cache, dest, version):
    root = work / f'{APP_NAME}-Windows'
    game(root / 'game')
    runtime(cache, 'win-x64.zip', root / 'runtime')
    src = work / 'build-win'
    shutil.copytree(HERE / 'windows', src, ignore=shutil.ignore_patterns('*.exe', '*.syso'))
    shutil.copyfile(work / 'icon_amd64.syso', src / 'icon_amd64.syso')
    run('go','build','-trimpath','-ldflags=-s -w -H=windowsgui','-o',root / f'{APP_NAME}.exe','.',
        cwd=src, env=dict(os.environ, GOOS='windows', GOARCH='amd64', CGO_ENABLED='0', GOWORK='off'))
    lan_cert(root / 'game' / 'desktop' / 'lan-cert.exe', 'windows', 'amd64')
    copy_go_license(root / 'runtime')
    package(root, dest, version,
        launch=f'适用 Windows 10 / 11（x64）。右键压缩包，选「全部解压缩」，双击「{APP_NAME}.exe」。\n请保留同目录的 game 和 runtime 两个文件夹。无需安装 Node.js。',
        network='若 Windows 防火墙询问是否允许 Node.js 接入，请只允许家里的专用网络。',
        notice='启动器没有商业代码签名。遇到发布者提示，请先核对来源。无需管理员权限。',
        saves=r'%LOCALAPPDATA%\EscapeHunt\saves')


def mac(work, cache, dest, version):
    root = work / f'{APP_NAME}-Mac'
    app = root / f'{APP_NAME}.app'
    res = app / 'Contents' / 'Resources'
    bin_dir = app / 'Contents' / 'MacOS'
    bin_dir.mkdir(parents=True)
    game(res / 'game')
    for arch, goarch in (('x64', 'amd64'), ('arm64', 'arm64')):
        runtime(cache, 'darwin-' + arch + '.tar.gz', work / arch)
        lan_cert(work / arch / 'lan-cert', 'darwin', goarch)
    shutil.copyfile(work / 'arm64' / 'LICENSE', res / 'LICENSE-Node.txt')
    copy_go_license(res)
    info = plistlib.loads((HERE / 'mac' / 'Info.plist').read_bytes())
    if version:
        info['CFBundleShortVersionString'] = version
    (app / 'Contents' / 'Info.plist').write_bytes(plistlib.dumps(info))
    shutil.copyfile(work / 'AppIcon.icns', res / 'AppIcon.icns')
    run('lipo','-create',work / 'arm64/node',work / 'x64/node','-output',bin_dir / 'node')
    helper = bin_dir / 'lan-cert'
    run('lipo', '-create', work / 'arm64/lan-cert', work / 'x64/lan-cert', '-output', helper)
    helper.chmod(0o755)
    run('codesign', '--force', '--sign', '-', '--timestamp=none', helper)
    run('clang','-fobjc-arc','-framework','Cocoa','-arch','arm64','-arch','x86_64',
        '-mmacosx-version-min=13.5','-Oz','-Wall','-Wextra',HERE / 'mac/Launcher.m','-o',bin_dir / 'EscapeHunt')
    run('codesign','--force','--sign','-','--timestamp=none',app)
    run('codesign','--verify','--all-architectures','--deep','--strict',app)
    package(root, dest, version,
        launch=f'适用 macOS 13.5 及以上，支持 Apple 芯片和 Intel。解压，双击「{APP_NAME}」应用。无需另装运行环境。',
        network='如果 macOS 询问是否允许访问本地网络或接受传入连接，请允许家庭网络联机。',
        notice='此版本未经过 Apple 公证。如提示无法验证开发者，请先核实来源，再参考 Apple 的单个应用打开说明。\nhttps://support.apple.com/zh-cn/102445',
        saves='~/Library/Application Support/EscapeHunt/saves')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='包含三个官方 Node.js 发行包的目录')
    parser.add_argument('output', type=Path, help='输出目录')
    parser.add_argument('--version', help='本次发行版本号')
    args = parser.parse_args()
    target = args.output.resolve()
    target.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.escape-',dir=target) as tmp:
        work = Path(tmp)
        run(sys.executable,HERE / 'icon/build.py',work)
        windows(work, args.cache.resolve(), target, args.version)
        mac(work, args.cache.resolve(), target, args.version)
