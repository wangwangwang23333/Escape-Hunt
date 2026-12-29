"""离线核对两个桌面包的文件清单、游戏内容及启动器架构。"""
import argparse
from pathlib import Path
import plistlib
import stat
from struct import unpack_from
import zipfile
import zlib

ROOT = Path(__file__).resolve().parent.parent
APP_NAME = '客厅主持台'
APP = f'{APP_NAME}.app/Contents/'
MAC = {'Info.plist', 'MacOS/EscapeHunt', 'MacOS/node', 'MacOS/lan-cert', '_CodeSignature/CodeResources',
       'Resources/AppIcon.icns', 'Resources/LICENSE-Node.txt', 'Resources/LICENSE-Go.txt'}
WINDOWS = {f'{APP_NAME}.exe', 'runtime/node.exe', 'runtime/LICENSE', 'runtime/LICENSE-Go.txt',
           'game/desktop/lan-cert.exe'}
TEXT = {'.cjs', '.js', '.mjs', '.html', '.css', '.svg', '.txt'}


def game_files():
    names = {'server.cjs', 'desktop/boot.cjs', 'vendor/qrcode.js', 'vendor/LICENSE.txt',
             'public/index.html', 'public/app.js', 'public/screen-music.js', 'public/audio/night-lift.mp3', 'public/tutorial.html', 'public/manual.txt'}
    names.update(p.relative_to(ROOT).as_posix() for p in (ROOT / 'server').glob('*.cjs'))
    names.update({'vendor/ws/index.js', 'vendor/ws/LICENSE', 'vendor/ws/package.json'})
    names.update(p.relative_to(ROOT).as_posix() for p in (ROOT / 'vendor/ws/lib').glob('*.js'))
    for file in (ROOT / 'public').rglob('*'):
        if not file.is_file() or file.name in {'.DS_Store', 'night-lift-live.wav'}:
            continue
        name = file.relative_to(ROOT)
        if (file.is_symlink() or file.suffix not in TEXT | {'.png', '.wav', '.mp3', '.webp', '.woff2'}
                or any(part.startswith('.') or part in {'data', 'floor-saves', 'port.txt'}
                       for part in name.parts)):
            raise ValueError(f'请检查公开资源目录中的文件 {name}')
        names.add(name.as_posix())
    return names


def check_windows(archive, name, subsystem):
    with archive.open(name) as file:
        header = file.read(4096)
    offset = unpack_from('<I', header, 60)[0] if len(header) >= 64 else 0
    if (header[:2] != b'MZ' or offset < 64 or offset + 94 > len(header)
            or unpack_from('<4sH', header, offset) != (b'PE\0\0', 0x8664)
            or unpack_from('<H', header, offset + 24)[0] != 0x20b
            or unpack_from('<H', header, offset + 24 + 68)[0] != subsystem):
        raise ValueError(f'Windows x64 可执行文件格式或子系统错误 {name}')


def check_mac(archive, name):
    info = archive.getinfo(name)
    if not (info.external_attr >> 16) & stat.S_IXUSR:
        raise ValueError(f'缺少可执行权限 {name}')
    with archive.open(info) as file:
        header = file.read(48)
        if len(header) != 48 or unpack_from('>II', header) != (0xcafebabe, 2):
            raise ValueError(f'缺少 Mac 通用二进制文件头 {name}')
        cpus = {0x01000007, 0x0100000c}  # x86_64 and arm64
        for pos in (8, 28):
            cpu, _, offset, size, _ = unpack_from('>5I', header, pos)
            if cpu not in cpus or size < 32 or offset + size > info.file_size:
                raise ValueError(f'Mac 架构或文件长度错误 {name}')
            cpus.remove(cpu)
            file.seek(offset)
            magic, actual, _, kind = unpack_from('<4I', file.read(16))
            if (magic, actual, kind) != (0xfeedfacf, cpu, 2):
                raise ValueError(f'Mac Mach-O 可执行文件损坏 {name}')


def verify(directory, platform, sources):
    path = directory / f'{APP_NAME}-{platform}.zip'
    prefix = path.stem + '/'
    mac = platform == 'Mac'
    game = prefix + (APP + 'Resources/' if mac else '') + 'game/'
    expected = {prefix + '先读我.txt'} | {game + name for name in sources}
    expected.update(prefix + name for name in ({APP + n for n in MAC} if mac else WINDOWS))
    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        if names - expected:
            raise ValueError(f'{path.name} 包含清单以外的文件 {sorted(names - expected)}')
        if expected - names:
            raise ValueError(f'{path.name} 缺少必要文件 {sorted(expected - names)}')
        if len(names) != len(archive.infolist()):
            raise ValueError(f'{path.name} 中存在重名文件')
        for info in archive.infolist():
            if not stat.S_ISREG(info.external_attr >> 16) or not info.file_size:
                raise ValueError(f'应为非空普通文件 {info.filename}')
        bad = archive.testzip()
        if bad:
            raise ValueError(f'压缩包校验失败 {bad}')
        for name in sorted(sources):
            source = ROOT / name
            before, after = source.read_bytes(), archive.read(game + name)
            if source.suffix in TEXT:
                before, after = before.replace(b'\r\n', b'\n'), after.replace(b'\r\n', b'\n')
            if before != after:
                raise ValueError(f'与当前源码不一致 {game + name}')
        readme = archive.read(prefix + '先读我.txt').decode('utf-8-sig')
        if not readme.startswith(APP_NAME) or f'「{APP_NAME if mac else APP_NAME + ".exe"}」' not in readme:
            raise ValueError('启动说明与应用名称不一致')
        if mac:
            info = plistlib.loads(archive.read(prefix + APP + 'Info.plist'))
            if any(info.get(key) != APP_NAME for key in ('CFBundleName', 'CFBundleDisplayName')):
                raise ValueError('Mac 应用名称与文件名不一致')
            for exe in ('EscapeHunt', 'node', 'lan-cert'):
                check_mac(archive, prefix + APP + 'MacOS/' + exe)
        else:
            check_windows(archive, prefix + f'{APP_NAME}.exe', 2)  # GUI
            check_windows(archive, prefix + 'runtime/node.exe', 3)  # Console
            check_windows(archive, game + 'desktop/lan-cert.exe', 3)
    print(f'{path.name} 校验通过，共 {len(names)} 个文件')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='包含两个 ZIP 的目录')
    args = parser.parse_args()
    try:
        files = game_files()
        for target in ('Mac', 'Windows'):
            verify(args.directory, target, files)
    except (OSError, ValueError, zipfile.BadZipFile, EOFError, zlib.error) as error:
        parser.exit(1, f'校验失败，{error}\n')
