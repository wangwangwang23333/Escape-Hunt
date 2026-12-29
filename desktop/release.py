"""在 Mac 上构建、测试、校验两个桌面包。仅写本地文件。"""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile

import build
import verify


def acquire(cache, suffix):
    name = f'node-v{build.VERSION}-{suffix}'
    dest = cache / name
    expected = build.HASH[suffix]
    if dest.is_file() and hashlib.sha256(dest.read_bytes()).hexdigest() == expected:
        return
    print('下载并校验', name, flush=True)
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        file = Path(tmp) / name
        build.run('curl', '--proto', '=https', '--proto-redir', '=https', '--fail',
                  '--location', '--silent', '--show-error', '--retry', '3', '--max-time', '300',
                  f'https://nodejs.org/dist/v{build.VERSION}/{name}', '--output', file)
        if hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            raise ValueError('下载的文件未通过 SHA-256 校验 ' + name)
        file.replace(dest)


def release(cache, output, version):
    if sys.platform != 'darwin':
        raise ValueError('本地构建需要 macOS，也可在 GitHub Actions 网页中运行桌面版打包。')
    if not re.fullmatch(r'(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}', version):
        raise ValueError('请使用三段数字版本号，例如 2.0.1')
    for tool in ('go', 'clang', 'lipo', 'codesign', 'curl'):
        if not shutil.which(tool):
            raise ValueError('缺少构建工具 ' + tool + '，详见 README.md')
    print('准备桌面版', version, flush=True)
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    for suffix in build.HASH:
        acquire(cache, suffix)

    with tempfile.TemporaryDirectory(dir=output, prefix='.build-') as tmp:
        work = Path(tmp).resolve()
        arch = 'arm64' if platform.machine() == 'arm64' else 'x64'
        build.runtime(cache, 'darwin-' + arch + '.tar.gz', work / 'tests')
        print('运行游戏及启动器测试', flush=True)
        tests = sorted((build.SOURCE / 'test').glob('*.test.cjs'))
        if not tests:
            raise ValueError('缺少游戏测试')
        build.run(work / 'tests/node', '--no-warnings', '--test', '--test-reporter=dot', *tests, cwd=build.SOURCE)
        build.run('go', 'test', '-count=1', './...', cwd=build.HERE / 'windows')
        build.run('go', 'test', '-count=1', '-ldflags=-linkmode=external', './...', cwd=build.HERE / 'lan-cert')
        print('编译并检查 Windows 和 Mac 版', flush=True)
        staged = work / 'packages'
        staged.mkdir()
        build.run(sys.executable, build.HERE / 'build.py', cache, staged, '--version', version)
        sources = verify.game_files()
        files = []
        for target in ('Mac', 'Windows'):
            verify.verify(staged, target, sources)
            files.append(staged / f'{build.APP_NAME}-{target}.zip')
        sums = staged / 'SHA256SUMS.txt'
        sums.write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest() + '  ' + f.name + '\n'
                                for f in files), encoding='utf-8')
        # Do not overwrite the previous packages until both new archives have passed.
        for file in files + [sums]:
            file.replace(output / file.name)
    print('打包完成', output, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=build.SOURCE / '.desktop-cache' / 'node')
    parser.add_argument('--output', type=Path, default=build.SOURCE / 'dist')
    parser.add_argument('--version', default=json.loads((build.SOURCE / 'package.json').read_text())['version'])
    args = parser.parse_args()
    try:
        release(args.cache.resolve(), args.output.resolve(), args.version)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f'打包失败，{error}\n')
