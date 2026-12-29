#!/usr/bin/env python3
"""Imnormal 検索導線の一括配備。Linux / Python 3.9 以上。
既定は照合のみ。--apply は一覧、ガイド、既存2記事の順に独立して適用。
失敗した段階のみ従来の手順で復元し、完了済みの段階は維持する。
管理サービスを識別できた場合のみ、最終段階で再読み込みまたは再起動する。
"""
import argparse
import hashlib
import os
import signal
import sys
from pathlib import Path


class Halt(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Halt(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load_stages(port):
    require(len(SOURCES) == 3, '配備スクリプトの件数が異なります。')
    compiled = []
    for name, digest, source in SOURCES:
        require(sha(source.encode('utf-8')) == digest,
                '配備スクリプトが照合表と一致しません。 ' + name)
        compiled.append((name, compile(source, name, 'exec')))
    stages=[]
    for name, code in compiled:
        env={'__name__': name}
        exec(code, env)
        env['PORT']=port
        stages.append(env)
    overview, meta, guides = stages
    require(overview['valid_manifest']() and guides['valid_manifest']() and
            overview['MANIFEST']['Home.html'][1] == guides['MANIFEST']['Home.html'][0],
            'ホームの切り替え元を確認できません。')
    return overview, meta, guides


def prefetch(stage, wanted):
    """取得した候補ファイルはメモリ内でのみ保持。各配備処理でも再度照合する。"""
    request = stage['request']
    raw = stage['RAW']
    cache = {}
    for name, digest in wanted.items():
        url = raw + name
        reply = request(url)
        require(sha(reply[0]) == digest, '取得した候補が一致しません。 ' + name)
        cache[url] = reply

    def cached(url, *args, **kwargs):
        if url.startswith(raw):
            require(url in cache and not args and not kwargs, '未確認の候補です。')
            return cache[url]
        return request(url, *args, **kwargs)

    stage['request'] = cached


def metadata_ready(meta, root):
    meta['directory_ok'](root/'scripts')
    view = root/'Career_detail.html'
    require(not view.is_symlink() and view.is_file() and view.stat().st_size <= meta['LIMIT'] and
            sha(view.read_bytes()) == meta['TEMPLATE_HASH'], '既存記事のテンプレートが違います。')
    main_hash = meta['file_hash'](root/'main.py')
    require(main_hash in meta['MAIN_HASHES'], 'main.py が基準版と異なります。上書きしません。')
    ready = main_hash == meta['MAIN_HASHES'][1]
    require(meta['file_hash'](root/meta['HELPER']) == (meta['HELPER_HASH'] if ready else ''),
            '記事モジュールの状態が想定外です。')
    return ready


def guard_root(stage, root):
    # 各段階の照合中に配信元が切り替わったら別の配信元への適用を止める。
    resolve = stage['web_root']
    def checked():
        current = resolve()
        require(current == root, '配信元が変わりました。')
        return current
    stage['web_root'] = checked


def verify_overview_on_final_home(overview, guides, root):
    # ガイド反映後は Home.html の候補値だけを一時的に読み替えた照合専用の処理。
    # 一覧の他4ファイル、バージョン付きURL、ローカル側と公開側の照合はすべて維持。
    pair = overview['MANIFEST']['Home.html']
    previous = pair[1]
    pair[1] = guides['MANIFEST']['Home.html'][1]
    try:
        require(set(overview['inspect'](root).values()) == {1},
                'ガイド更新後の一覧ファイルが揃っていません。')
        overview['run']('check')
    finally:
        pair[1] = previous


def run(stages, apply):
    overview, meta, guides = stages
    require(sys.platform.startswith('linux') and sys.version_info >= (3,9),
            'Linux 上の Python 3.9 以上で実行してください。')
    require(os.geteuid() != 0, 'sudo を付けずに配信ユーザーで実行してください。')
    root = overview['web_root']()
    overview['directory_ok'](root)
    for stage in stages:
        guard_root(stage, root)
    guides['directory_ok'](root/'data')
    present = [os.path.lexists(root/name) for name in guides['GUIDES']]
    require(all(present) or not any(present), 'ガイドに新旧の混在があります。変更しません。')
    complete = all(present)
    if complete:
        require(set(guides['inspect'](root).values()) == {1}, 'ガイド版のホームを確認できません。')
        verify_overview_on_final_home(overview, guides, root)
        guides['run']('check')
        refresh = False
    else:
        versions = set(overview['inspect'](root).values())
        require(len(versions) == 1, '一覧ファイルに新旧の混在があります。変更しません。')
        refresh = versions == {0}
        for local in (True,False):
            guides['verify_pages'](guides['GUIDES'], 0, local)
    ready = metadata_ready(meta, root)
    if not apply:
        if not complete:
            overview['run']('check')
        meta['run']('check')
        print('SEARCH_CHECK_OK  変更はありません。')
        return

    print('候補を取得し、必要なファイルを一括照合します。', flush=True)
    for stage, needed in ((overview,refresh), (guides,not complete)):
        if needed:
            prefetch(stage,{name:pair[1] for name,pair in stage['MANIFEST'].items()})
    if not ready:
        prefetch(meta,{'main.py':meta['MAIN_HASHES'][1], meta['HELPER']:meta['HELPER_HASH']})
    if not complete:
        print('1/3  一覧と検索用リンク', flush=True)
        overview['run']('apply' if refresh else 'check')
        print('2/3  ガイド3件とホーム', flush=True)
        guides['run']('apply')
    else:
        print('1/3・2/3  一覧とガイドは配備済み。配信元と公開URLを照合しました。', flush=True)
    print('STATIC_OK  一覧・ガイド・ホームを確認しました。', flush=True)
    print('3/3  既存の体験談2件の検索タイトル・説明文', flush=True)
    try:
        meta['run']('check' if ready else 'apply')
        # サービスの再読込後も全ページを両経路で再確認。
        if not ready or not complete:
            verify_overview_on_final_home(overview, guides, root)
            guides['run']('check')
        require(metadata_ready(meta, root), '記事の更新を確認できません。')
    except BaseException:
        print('PARTIAL  静的ページの反映は完了しています。記事の適用または最終確認が完了していません。', flush=True)
        raise
    print('IMNORMAL_SEARCH_OK  一覧・ガイド3件・体験談2件を確認しました。', flush=True)


def interrupted(signum, frame):
    raise Halt('中断されました。')


def main():
    parser=argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--port',required=True,type=int)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply',action='store_true',help='3段階の更新を適用')
    mode.add_argument('--rollback-guides',action='store_true',help='追加ガイドとそのホーム変更だけを復元')
    args=parser.parse_args()
    if not 1<=args.port<=65535: parser.error('ポート番号を確認してください。')
    for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
        signal.signal(sig, interrupted)
    known=(Halt,)
    try:
        stages=load_stages(args.port)
        known+=tuple(stage['Stop'] for stage in stages)
        if args.rollback_guides:
            stages[2]['run']('rollback')
        else:
            run(stages, args.apply)
    except (Exception, KeyboardInterrupt) as exc:
        print('STOP ',str(exc) if isinstance(exc,known) else type(exc).__name__+'。確認に失敗しました。')
        sys.exit(1)


# このファイルだけで各段階を再現する。未変更の配備コードを取り込み、実行前に照合する。
SOURCES = (
    ('release_overview.py', '0b6328886c96fb90a156b62e3331b6876b6457a92efbed8124b1c24932d90882', r'''#!/usr/bin/env python3
"""Imnormal の体験談一覧、ホーム、詳細の静的ファイル5件を更新する。Linux / Python 3.7 以上。
既定では確認だけ。--apply で対象を照合してから更新。--rollback で元の版へ戻す。
配信中プロセスと同じ一般ユーザー専用。root・sudo 不要。秘密鍵、AWS API、DB は使わない。
"""
import argparse
import fcntl
import hashlib
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REVISION = '586df1b1ca17f11f39149ebb17cd947e4f138587'
MANIFEST = {
    "Career_overview.html": [
        "8ef10bce1cace593abc4e6eccb548c6deb79a603d420a8aedabfa4ebf7a6a7c6",
        "ebadcdcd6495d3568013d12b31466afa812a3c376c8413e2692674a0ce9425e2"
    ],
    "Home.html": [
        "72f6cba2b476875a7e5c0d129473af16f3a967d6cdbdc73aaf08335b74e07742",
        "1b361391b5b36249e20c69f85aec3a7d58627a01ba585c0c4fa1e1290e73c4c1"
    ],
    "css/career_overview.css": [
        "78ca52f60710eb20518e1f2b434e1f00d5555fdfeae46e0ac87908349432e3ee",
        "c99cf73b0d2177348dd9ea0af3fc1673f164b091bddc7f7cb823ba69757acc50"
    ],
    "js/career_detail.js": [
        "d0073bc35d3871fde0e4d645a37ada12e8007d7750f9446ad22ad6623fb354f6",
        "84b8872e51bd7bd4a2525c3d61ba4fddde94fe468359bc3c9df71c4774045cfd"
    ],
    "js/career_overview.js": [
        "975109ad1781e4140455f74a183d918189c000d8e6201b48fff17328e8f50d55",
        "cbbf9b35091da87f6ebb48cbb1ba9e49f59d57a4920aad2500ba770d76300111"
    ]
}
ALLOWED = frozenset([
    "Career_overview.html",
    "Home.html",
    "css/career_overview.css",
    "js/career_detail.js",
    "js/career_overview.js"
])
QUERIES = {
    "css/career_overview.css": [
        "?v=20261214-2",
        "?v=20261228-2"
    ],
    "js/career_detail.js": [
        "?v=20261228-3",
        "?v=20261228-3"
    ],
    "js/career_overview.js": [
        "?v=20261228-1",
        "?v=20261228-2"
    ]
}


def valid_manifest():
    if not ALLOWED or not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch("[0-9a-f]{40}", REVISION):
        return False
    if set(QUERIES) != {name for name in ALLOWED if name.endswith(('.css','.js'))}:
        return False
    for values in QUERIES.values():
        if len(values) != 2 or any(not re.fullmatch(r'\?v=[A-Za-z0-9._-]+', q) for q in values):
            return False
    for name, pair in MANIFEST.items():
        if not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]:
            return False
        for value in pair:
            if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
                return False
    return True
PORT = None
HOST = 'www.imnormal.jp'
# CSS・JS を先に配置し、一覧、本体への入口の順に切り替える。
ORDER = sorted(ALLOWED, key=lambda s: (s.endswith('.html'), s == 'Home.html', s))
RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024
PRESERVE_0775 = frozenset(n for n in ALLOWED if n.endswith(('.html', '.css', '.js')))

class Stop(Exception):
    pass

def report(*items, **kwargs):
    try:
        print(*items, **kwargs)
    except OSError:
        pass

def require(ok, why):
    if not ok:
        raise Stop(why)

def sha(payload):
    return hashlib.sha256(payload).hexdigest()

def directory_ok(path):
    st = path.lstat()
    folder = path.name if path.name in ('css', 'js') else '作業ディレクトリ'
    require(stat.S_ISDIR(st.st_mode) and path.resolve(strict=True) == path,
            folder + ' が実ディレクトリではありません。')
    require(st.st_uid == os.geteuid(),
            folder + ' の所有者が実行ユーザーと異なります。sudo で再実行しないでください。')
    require(not st.st_mode & 0o022 and os.access(path, os.W_OK | os.X_OK),
            folder + ' の権限を確認してください。モード ' + format(stat.S_IMODE(st.st_mode),'04o'))

def web_root():
    # このホストの FastAPI の待ち受けに限定。環境変数やコマンドラインは出力しない。
    require(shutil.which('ss') is not None, '配信プロセスの確認に必要な ss がありません。')
    p = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True, timeout=8, text=True)
    require(p.returncode == 0, '待ち受けの確認に失敗しました。ss 終了コード ' + str(p.returncode))
    pids = set(re.findall(r'pid=(\d+)',p.stdout))
    require(pids, '配信プロセスを特定できません。Imnormal の実行ユーザーと待ち受けポートを確認してください。')
    roots = {Path('/proc',pid,'cwd').resolve(strict=True) for pid in pids}
    require(len(roots) == 1, '配信プロセスの作業場所を特定できません。')
    root = roots.pop()
    require((root/'main.py').is_file() and not (root/'main.py').is_symlink() and
            (root/'scripts/career_detail.py').is_file(), 'Imnormal の配信元を確認できません。')
    return root

def permissions(path):
    """更新・復元でアクセス範囲が変わらないことを比較する。"""
    st = path.lstat()
    acl_name = 'system.posix_acl_access'
    acl = (os.getxattr(path, acl_name, follow_symlinks=False)
           if acl_name in os.listxattr(path, follow_symlinks=False) else None)
    return st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), acl

def read_file(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    mode = stat.S_IMODE(st.st_mode)
    label = ' ' + path.name + ' モード ' + format(mode,'04o')
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, '所有者とリンクを保護するため、単独の通常ファイルだけを更新できます。' + label)
    require(st.st_uid == os.geteuid(), '所有者が実行ユーザーと異なります。sudo で再実行しないでください。' + label)
    require(st.st_size <= LIMIT, 'サイズ上限を超えています。' + label)
    # 元から 0775 の静的ファイルだけを同一権限で保存。退避・復元・一時コピーも同一条件。
    parent = path.parent
    if parent.name.startswith('.ui-update-'):
        parent = parent.parent
    key = parent.name + '/' + path.name if parent.name in ('css', 'js') else path.name
    legacy_file = mode == 0o775 and key in PRESERVE_0775
    require(legacy_file or mode == 0o664 or (mode & 0o7133) == 0,
            '対象外のファイル権限です。' + label)
    require(st.st_gid in {os.getegid(), *os.getgroups()}, '元の所有グループを維持できません。' + label)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        require('security.capability' not in os.listxattr(fd),
                '拡張権限付きのファイルは更新できません。' + label)
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    if legacy_file:
        require(sha(data) in MANIFEST[key] and b'\x00' not in data,
                '基準版または候補版に一致しない静的ファイルです。' + label)
        content = data.decode('utf-8-sig').lstrip()
        require(content and not content.startswith('#!') and
                (not key.endswith('.html') or content.lower().startswith('<!doctype html>')),
                '静的ファイルの形式が異なります。' + label)
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def inspect(root):
    states = {}
    for parent in {root} | {(root / name).parent for name in ORDER}:
        directory_ok(parent)
    unexpected = []
    blocked = []
    for name in ORDER:
        try:
            actual = file_hash(root/name)
        except Stop as exc:
            blocked.append(str(exc))
            continue
        except OSError as exc:
            blocked.append('照合できません。 ' + name + ' ' + type(exc).__name__)
            continue
        if actual not in MANIFEST[name]:
            unexpected.append(name)
        else:
            states[name] = MANIFEST[name].index(actual)
    if unexpected:
        blocked.append('基準版と異なるファイルあり。上書きしません。 ' + ', '.join(unexpected))
    require(not blocked, ' / '.join(blocked))
    return states

def request(url, local=False):
    expected = b'200'
    field = '%{content_type}'
    cmd = ['curl','-q','--proto','=https','--noproxy','*','--silent',
           '--max-time','15','--connect-timeout','6','--max-filesize',str(LIMIT),
           '--header','Cache-Control: no-cache','-w','\n%{http_code} ' + field]
    if local:
        cmd.extend(['--resolve', HOST+':443:127.0.0.1'])
    # GETの一時障害だけを再試行。証明書エラーやファイル内容の不一致は再試行しない。
    origin = '配信元' if local else ('GitHub' if url.startswith(RAW) else '公開URL')
    delays = (0, 1, 2, 4) if origin == 'GitHub' else (0, 1)
    for delay in delays:
        if delay:
            time.sleep(delay)
        p = subprocess.run(cmd+[url],capture_output=True,timeout=18)
        content,sep,result = p.stdout.rpartition(b'\n')
        code = result[:3] if sep and result[:3].isdigit() else b'000'
        if p.returncode == 0 and code == expected:
            break
        if p.returncode not in (6,7,18,28,52,55,56) and not (
            p.returncode == 0 and code in (b'408',b'429',b'500',b'502',b'503',b'504')
        ):
            break
    require(p.returncode == 0 and sep and len(content)<=LIMIT and result.startswith(expected + b' '),
            origin + 'からHTTPSで取得できません。 ' + url.split('/')[2] + ' / ' + url.rsplit('/',1)[-1]
            + ' HTTP ' + code.decode('ascii') + ' curl ' + str(p.returncode))
    return content, result[4:].split(b';')[0].lower()

def candidate(name):
    content, _ = request(RAW+name)
    require(sha(content)==MANIFEST[name][1], 'GitHub の内容が候補版と異なります。 '+name)
    return content

def smoke(version, local):
    # ローカル Nginx もホスト名と TLS 証明書を検証する。ログインや申込は行わない。
    types = {'.html':(b'text/html',),'.css':(b'text/css',),'.js':(b'text/javascript',b'application/javascript',b'application/x-javascript')}
    for name in ORDER:
        # 通常URLに加えて、各画面が実際に読むバージョン付きURLも検証する。
        for suffix in (['', QUERIES[name][version]] if name in QUERIES else ['']):
            content, mime = request('https://'+HOST+'/'+name+suffix, local)
            require(mime in types[Path(name).suffix] and sha(content)==MANIFEST[name][version],
                    ('配信元' if local else '公開URL')+'の内容または種類が一致しません。 '+name+suffix)

def private_dir(path):
    path.mkdir(mode=0o700,exist_ok=True)
    private_dir_check(path)

def private_dir_check(path):
    directory_ok(path)
    require(not path.lstat().st_mode & 0o077, '退避先または一時ディレクトリの公開範囲を確認してください。')

def sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def make_backup(root,backup):
    for name in ORDER:
        path = backup/name
        if path.parent != backup:
            private_dir(path.parent)
        if file_hash(path) == '':
            require(file_hash(root/name)==MANIFEST[name][0], '退避前に対象が変わりました。')
            shutil.copy2(root/name,path,follow_symlinks=False)
            group = (root/name).lstat().st_gid
            if path.lstat().st_gid != group:
                os.chown(path, -1, group, follow_symlinks=False)
            with path.open('rb') as fd:
                os.fsync(fd.fileno())
        require(file_hash(path)==MANIFEST[name][0] and permissions(root/name)==permissions(path),
                '退避の照合に失敗。 '+name)

    for folder in { (backup/p).parent for p in ORDER }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def restore_sources(backup):
    private_dir_check(backup.parent)
    private_dir_check(backup)
    for name in ORDER:
        if (backup/name).parent != backup:
            private_dir_check((backup/name).parent)
        require(file_hash(backup/name)==MANIFEST[name][0], '元の版を確認できません。 '+name)

def write_one(root,name,data,source,dest,meta):
    path = root/name
    directory_ok(path.parent)
    require(sha(data)==MANIFEST[name][dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.ui-update-') as stage:
        private_dir_check(Path(stage))
        temp=Path(stage)/path.name
        fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            st=meta.lstat()
            if st.st_gid != os.fstat(f.fileno()).st_gid:
                os.fchown(f.fileno(), -1, st.st_gid)
            shutil.copystat(meta,temp,follow_symlinks=False)
            if dest == 1:
                os.utime(temp,None)
            os.fsync(f.fileno())
        require(permissions(temp)==permissions(meta)==permissions(path),
                '元の所有者・権限を維持できません。 '+name)
        require(file_hash(temp)==MANIFEST[name][dest] and file_hash(path)==MANIFEST[name][source],
                '配置直前の照合に失敗。 '+name)
        os.replace(temp,path)
    sync_dir(path.parent)

def rollback(root,backup):
    states=inspect(root)
    restore_sources(backup)
    for name in reversed(ORDER):
        if states[name] == 1:
            old = backup/name
            write_one(root,name,read_file(old),1,0,old)
    require(set(inspect(root).values())=={0}, '復元後の照合に失敗。')

def recover(root,backup):
    previous = {sig:signal.signal(sig,signal.SIG_IGN)
                for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
    try:
        rollback(root,backup)
        report(f'RESTORED  元の{len(ORDER)}ファイルへの復元を確認しました。',flush=True)
        smoke(0,True)
        smoke(0,False)
        report('ROLLBACK_OK  元の配信内容を確認しました。')
    except BaseException as exc:
        report('要確認  復元または復元後の配信を確認できません。退避を保持しています。', str(exc) if isinstance(exc,Stop) else type(exc).__name__)
        raise Stop('自動再実行を中止してください。')
    finally:
        for sig,old in previous.items():
            signal.signal(sig,old)

def deploy(root,backup,states):
    require(set(states.values())=={0},'新旧の混在を検出しました。配備を停止します。')
    report('基準版を確認。配信元と公開URLを照合しています。',flush=True)
    smoke(0,True)
    smoke(0,False)
    package={n:candidate(n) for n in ORDER}
    require(web_root()==root and inspect(root)==states,'配信元が変わりました。')
    make_backup(root,backup)
    require(inspect(root)==states,'退避後の照合に失敗。')
    report(f'画面{len(ORDER)}件の取得、照合、更新前の退避が完了。',flush=True)
    try:
        for name in ORDER:
            write_one(root,name,package[name],0,1,backup/name)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    report(f'DEPLOY_OK  {REVISION[:7]}  {len(ORDER)}件のファイルと配信元・公開URLの確認が完了しました。')

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(len(ORDER)==len(ALLOWED) and set(ORDER)==ALLOWED and valid_manifest(),'照合表が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        states=inspect(root)
        report('Imnormal ' + REVISION[:7] + '  基準版',list(states.values()).count(0),'候補版',sum(states.values()),flush=True)
        if action=='check':
            require(len(set(states.values()))==1,'基準版と候補版が混在しています。')
            smoke(states[ORDER[0]],True)
            smoke(states[ORDER[0]],False)
            report('CHECK_OK  変更はありません。')
            return
        if action=='apply' and set(states.values())=={1}:
            smoke(1,True)
            smoke(1,False)
            report('ALREADY_OK  配備済み。変更はありません。')
            return
        if action=='rollback' and set(states.values())=={0}:
            report('BASE_OK  既に元の版です。')
            return
        home=Path.home().resolve(strict=True)
        directory_ok(home)
        safe=home/'.imnormal-ui-backups'
        require(root!=home and root not in home.parents and safe not in root.parents and safe != root,
                '退避先が配信元と重なっています。')
        backup=safe/REVISION
        if action=='rollback':
            private_dir_check(safe)
            private_dir_check(backup)
            recover(root,backup)
        else:
            private_dir(safe)
            private_dir(backup)
            deploy(root,backup,states)
    finally:
        os.close(handle)

def interrupted(signum, frame):
    raise Stop('処理を中断しました。')

if __name__=='__main__':
    report('実行環境', sys.platform, 'Python', sys.version.split()[0], flush=True)
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('--port', type=int, required=True, help='このホストで FastAPI が待ち受けているポート')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='基準版に一致した場合に画面だけを更新')
    mode.add_argument('--rollback', action='store_true', help='退避した基準版に復元')
    args=parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('ポート番号を確認してください。')
    PORT=args.port
    for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
        signal.signal(sig,interrupted)
    try:
        run('apply' if args.apply else 'rollback' if args.rollback else 'check')
    except (Exception,KeyboardInterrupt) as exc:
        report('STOP ', str(exc) if isinstance(exc,Stop) else '照合・権限・通信を確認してください。 '+type(exc).__name__)
        sys.exit(1)
'''),
    ('release_article_meta.py', 'aff6e342eb47372d9b4f222476c11a20c9248d5adf9bd62fa9584c67cd9c05b0', r'''#!/usr/bin/env python3
"""Imnormal の公開記事2件の初期HTMLのタイトル・説明文・共有用メタ情報だけを更新する。Linux / Python 3.7 以上。
既定では確認だけ。--apply で対象を照合してから更新。--rollback で元の版へ戻す。
配信中プロセスと同じ一般ユーザー専用。確認済みのシステムサービスの再起動だけ sudo -n を使用する場合があります。
"""
import argparse
from html import escape
import fcntl
import hashlib
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REVISION = '707e919f186c30e57e20c166500c082ece004d99'
PORT = None
HOST = 'www.imnormal.jp'
RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024

class Stop(Exception):
    pass

def report(*items, **kwargs):
    try:
        print(*items, **kwargs)
    except OSError:
        pass

def require(ok, why):
    if not ok:
        raise Stop(why)

def sha(payload):
    return hashlib.sha256(payload).hexdigest()

def directory_ok(path):
    st = path.lstat()
    folder = path.name if path.name in ('css', 'js') else '作業ディレクトリ'
    require(stat.S_ISDIR(st.st_mode) and path.resolve(strict=True) == path,
            folder + ' が実ディレクトリではありません。')
    require(st.st_uid == os.geteuid(),
            folder + ' の所有者が実行ユーザーと異なります。sudo で再実行しないでください。')
    require(not st.st_mode & 0o022 and os.access(path, os.W_OK | os.X_OK),
            folder + ' の権限を確認してください。モード ' + format(stat.S_IMODE(st.st_mode),'04o'))

def web_root():
    # このホストの FastAPI の待ち受けに限定。環境変数やコマンドラインは出力しない。
    require(shutil.which('ss') is not None, '配信プロセスの確認に必要な ss がありません。')
    p = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True, timeout=8, text=True)
    require(p.returncode == 0, '待ち受けの確認に失敗しました。ss 終了コード ' + str(p.returncode))
    pids = set(re.findall(r'pid=(\d+)',p.stdout))
    require(pids, '配信プロセスを特定できません。Imnormal の実行ユーザーと待ち受けポートを確認してください。')
    roots = {Path('/proc',pid,'cwd').resolve(strict=True) for pid in pids}
    require(len(roots) == 1, '配信プロセスの作業場所を特定できません。')
    root = roots.pop()
    require((root/'main.py').is_file() and not (root/'main.py').is_symlink() and
            (root/'scripts/career_detail.py').is_file(), 'Imnormal の配信元を確認できません。')
    return root

def permissions(path):
    """更新・復元でアクセス範囲が変わらないことを比較する。"""
    st = path.lstat()
    acl_name = 'system.posix_acl_access'
    acl = (os.getxattr(path, acl_name, follow_symlinks=False)
           if acl_name in os.listxattr(path, follow_symlinks=False) else None)
    return st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), acl

def read_file(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    mode = stat.S_IMODE(st.st_mode)
    label = ' ' + path.name + ' モード ' + format(mode,'04o')
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, '所有者とリンクを保護するため、単独の通常ファイルだけを更新できます。' + label)
    require(st.st_uid == os.geteuid(), '所有者が実行ユーザーと異なります。sudo で再実行しないでください。' + label)
    require(st.st_size <= LIMIT, 'サイズ上限を超えています。' + label)
    verified_main = path.name == 'main.py' and mode in (0o755,0o775)
    require(verified_main or mode == 0o664 or (mode & 0o7133) == 0,
            '対象外のファイル権限です。' + label)
    require(st.st_gid in {os.getegid(), *os.getgroups()}, '元の所有グループを維持できません。' + label)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        require('security.capability' not in os.listxattr(fd),
                '拡張権限付きのファイルは更新できません。' + label)
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    if verified_main:
        require(sha(data) in MAIN_HASHES, 'main.py が基準版と一致しません。上書きしません。')
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def request(url, local=False):
    expected = b'200'
    field = '%{content_type}'
    cmd = ['curl','-q','--proto','=https','--noproxy','*','--silent',
           '--max-time','15','--connect-timeout','6','--max-filesize',str(LIMIT),
           '--header','Cache-Control: no-cache','-w','\n%{http_code} ' + field]
    if local:
        cmd.extend(['--resolve', HOST+':443:127.0.0.1'])
    # GETの一時障害だけを再試行。証明書エラーやファイル内容の不一致は再試行しない。
    origin = '配信元' if local else ('GitHub' if url.startswith(RAW) else '公開URL')
    delays = (0, 1, 2, 4) if origin == 'GitHub' else (0, 1)
    for delay in delays:
        if delay:
            time.sleep(delay)
        p = subprocess.run(cmd+[url],capture_output=True,timeout=18)
        content,sep,result = p.stdout.rpartition(b'\n')
        code = result[:3] if sep and result[:3].isdigit() else b'000'
        if p.returncode == 0 and code == expected:
            break
        if p.returncode not in (6,7,18,28,52,55,56) and not (
            p.returncode == 0 and code in (b'408',b'429',b'500',b'502',b'503',b'504')
        ):
            break
    require(p.returncode == 0 and sep and len(content)<=LIMIT and result.startswith(expected + b' '),
            origin + 'からHTTPSで取得できません。 ' + url.split('/')[2] + ' / ' + url.rsplit('/',1)[-1]
            + ' HTTP ' + code.decode('ascii') + ' curl ' + str(p.returncode))
    return content, result[4:].split(b';')[0].lower()

def private_dir(path):
    path.mkdir(mode=0o700,exist_ok=True)
    private_dir_check(path)

def private_dir_check(path):
    directory_ok(path)
    require(not path.lstat().st_mode & 0o077, '退避先または一時ディレクトリの公開範囲を確認してください。')

def sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def make_backup(root,backup,items):
    require(items == {'main.py':MAIN_HASHES}, '退避対象が異なります。')
    for name in items:
        path = backup/name
        if path.parent != backup:
            private_dir(path.parent)
        if file_hash(path) == '':
            require(file_hash(root/name)==items[name][0], '退避前に対象が変わりました。')
            shutil.copy2(root/name,path,follow_symlinks=False)
            group = (root/name).lstat().st_gid
            if path.lstat().st_gid != group:
                os.chown(path, -1, group, follow_symlinks=False)
            with path.open('rb') as fd:
                os.fsync(fd.fileno())
        require(file_hash(path)==items[name][0] and permissions(root/name)==permissions(path),
                '退避の照合に失敗。 '+name)

    for folder in { (backup/p).parent for p in items }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def write_one(root,name,data,source,dest,meta):
    require(name == 'main.py', '更新対象が異なります。')
    hashes = MAIN_HASHES
    path = root/name
    directory_ok(path.parent)
    require(sha(data)==hashes[dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.article-update-') as stage:
        private_dir_check(Path(stage))
        temp=Path(stage)/path.name
        fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            st=meta.lstat()
            if st.st_gid != os.fstat(f.fileno()).st_gid:
                os.fchown(f.fileno(), -1, st.st_gid)
            shutil.copystat(meta,temp,follow_symlinks=False)
            if dest == 1:
                os.utime(temp,None)
            os.fsync(f.fileno())
        require(permissions(temp)==permissions(meta)==permissions(path),
                '元の所有者・権限を維持できません。 '+name)
        require(file_hash(temp)==hashes[dest] and file_hash(path)==hashes[source],
                '配置直前の照合に失敗。 '+name)
        os.replace(temp,path)
    sync_dir(path.parent)

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(action in ('check','apply','rollback'), '操作が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        api_run(root, action)
        if action == 'apply':
            report('DEPLOY_OK  ' + REVISION[:7] + '  公開記事2件のタイトルと説明文を配信元と公開URLで確認しました。')
        elif action == 'rollback':
            report('ROLLBACK_OK  公開記事2件の基準版を確認しました。')
    finally:
        os.close(handle)


MAIN_HASHES = ('2f0f5b1dabd20ed29e4472c9ae0f12ba206b320c390f69f9b50153aeab461468',
               '1b79939e1348a2813fdd3c61df8556a447c770933b6acfd8f8f8fc734986ea32')
HELPER = 'scripts/career_detail_head.py'
HELPER_HASH = '22a2eb99284a8129d18bded7b4b487e534cf533464302a6556dcd118adabaee9'
TEMPLATE_HASH = '1638166d52981a23b3c25491495acf7b73b4c174044c3945ab87ac4f46fb20ec'
ARTICLES = (('/Career_detail.html?id=17&decision_id=3', '居心地の良い職場を離れ、', '日立製作所からコンサルへ。'),
            ('/Career_detail.html?id=25&decision_id=5', '自動車メーカーのエンジニアからコンサルへ', '自動車メーカーで開発を担当し、'))


def direct(suffix):
    p = subprocess.run(['curl','-q','--noproxy','*','-fs','--max-time','4',
                        '--max-filesize',str(LIMIT),'-H','Host: '+HOST,
                        '-H','X-Forwarded-Proto: https','-w','\n%{http_code}',
                        'http://127.0.0.1:'+str(PORT)+suffix],
                       capture_output=True, timeout=6)
    body, _, status = p.stdout.rpartition(b'\n')
    require(p.returncode == 0 and status == b'200' and len(body) <= LIMIT,
            'FastAPI から記事を取得できません。')
    return body


def matches(body, article, version, template):
    if version == 0:
        return body == template
    path, title, summary = article
    url = escape('https://' + HOST + path, quote=True)
    head, end, content = body.partition(b'</head>')
    expected = template.partition(b'</head>')[2]
    if not end or not expected or content != expected:
        return False
    head = head.decode('utf-8')
    def tag(key, value):
        prefix = r'<meta\s+id="career-detail-' + key + r'"[^<>]*?\bcontent="'
        return len(re.findall(prefix + re.escape(value), head)) == 1
    return ('<title id="career-detail-page-title">' + title in head
            and 'rel="canonical" href="' + url + '"' in head
            and tag('og-url', url + '"') and tag('og-title', title)
            and tag('og-description', summary) and tag('meta-description', summary))


def verify_articles(version, template, wait=False):
    until = time.monotonic() + (35 if wait else 0)
    while True:
        try:
            for article in ARTICLES:
                require(matches(direct(article[0]), article, version, template),
                        'FastAPI の記事表示が想定と異なります。' + article[0])
            break
        except (Stop, subprocess.TimeoutExpired):
            if time.monotonic() >= until:
                raise
            time.sleep(1)
    for local in (True, False):
        for article in ARTICLES:
            body, mime = request('https://' + HOST + article[0], local)
            require(mime == b'text/html' and matches(body, article, version, template),
                    ('配信元' if local else '公開URL')+'の記事が一致しません。'+article[0])


def listeners(root):
    require(web_root() == root, '配信元が変わりました。')
    ss = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True,
                        timeout=8, text=True, check=True)
    pids = {int(x) for x in re.findall(r'pid=(\d+)', ss.stdout)}
    require(pids, '待ち受けを確認できません。')
    for pid in pids:
        proc = Path('/proc', str(pid))
        require(proc.stat().st_uid == os.geteuid() and (proc/'cwd').resolve(strict=True) == root,
                '別の配信プロセスが含まれています。')
    return pids


def supervisor(root):
    # 秘密情報になりうる引数、環境変数は表示・保存しない。
    pids = listeners(root)
    kinds = set()
    managed = False
    reloadable = None
    for pid in sorted(pids):
        proc = Path('/proc',str(pid))
        argv = (proc/'cmdline').read_bytes().decode('utf-8','replace').strip('\0').split('\0')
        name = [os.path.basename(a) for a in argv[:4]]
        gunicorn = 'gunicorn' in name or argv[0].startswith('gunicorn: master [main:app]')
        uvicorn = 'uvicorn' in name
        if not (gunicorn or uvicorn):
            continue
        kinds.add('gunicorn' if gunicorn else 'uvicorn')
        if 'main:app' not in argv and not argv[0].startswith('gunicorn: master [main:app]'):
            continue
        if uvicorn and '--reload' in argv:
            return ('auto', pid)
        for cg in (proc/'cgroup').read_text().splitlines():
            path = cg.split(':',2)[-1]
            unit = path.split('/')[-1]
            if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.@-]*\.service',unit):
                continue
            if unit.startswith(('user@','session-','sshd','amazon-ssm','docker','containerd')):
                continue
            managed = True
            user = '/user.slice/' in path
            if not user and not path.startswith('/system.slice/'):
                continue
            args = ['systemctl'] + (['--user'] if user else [])
            p = subprocess.run(args+['show',unit,'-p','MainPID','-p','WorkingDirectory',
                                     '-p','ActiveState','-p','ControlGroup'],
                               capture_output=True, text=True, timeout=8)
            show = dict(s.split('=',1) for s in p.stdout.splitlines() if '=' in s)
            if (p.returncode == 0 and show.get('MainPID') == str(pid)
                    and show.get('ActiveState') == 'active' and show.get('ControlGroup') == path
                    and show.get('WorkingDirectory') in ('', '/', str(root))):
                return ('user' if user else 'system', unit)
        # Gunicorn の master へだけ HUP を送信できる。別の設定でのプリロードは要確認。
        if gunicorn and '--preload' not in argv:
            ppid = int(re.search(r'^PPid:\s*(\d+)',(proc/'status').read_text(),re.M)[1])
            if ppid not in pids and not argv[0].startswith('gunicorn: worker'):
                reloadable = ('hup', pid)
    if reloadable and not managed:
        return reloadable
    raise Stop('起動方法を特定できず、記事のファイルは変更していません。'
               ' 起動=' + ('/'.join(sorted(kinds)) or '未判定') +
               ' 待受数=' + str(len(pids)) + ' 管理元=' + ('systemd・照合不可' if managed else '未確認') + '。プロセスは停止していません。')


def reload_app(plan, root):
    mode, target = plan
    if mode == 'auto':
        return
    if mode == 'hup':
        require(supervisor(root) == plan, 'Gunicorn の管理元が切り替わりました。')
        os.kill(target, signal.SIGHUP)
        return
    require(mode in ('system','user') and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.@-]*\.service',target),
            '再起動方法を確認できません。')
    if mode == 'system':
        args = ['sudo','-n','systemctl']
    else:
        args = ['systemctl','--user']
    p = subprocess.run(args + ['restart',target], capture_output=True, timeout=65)
    require(p.returncode == 0, 'サービスの再起動ができません。'+target+' 終了コード '+str(p.returncode))


def put_helper(path, data):
    directory_ok(path.parent)
    require(sha(data) == HELPER_HASH, '追加モジュールの内容が異なります。')
    # 同じファイルシステム上で書き込みを完了した後、既存パスを置き換えずに公開する。
    fd, temp = tempfile.mkstemp(dir=str(path.parent), prefix='.detail-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fchmod(f.fileno(), 0o644)
            os.fsync(f.fileno())
        os.link(temp, path, follow_symlinks=False)
    finally:
        os.unlink(temp)
    sync_dir(path.parent)
    require(file_hash(path) == HELPER_HASH, '追加モジュールの照合に失敗しました。')


def api_run(root, action):
    directory_ok(root)
    directory_ok(root/'scripts')
    main, helper = root/'main.py', root/HELPER
    view = root/'Career_detail.html'
    require(not view.is_symlink() and view.is_file() and view.stat().st_size <= LIMIT,
            'Career_detail.html を確認できません。')
    template = view.read_bytes()
    require(sha(template) == TEMPLATE_HASH, '記事のHTMLテンプレートが基準版と違います。')
    mh, hh = file_hash(main), file_hash(helper)
    require(mh in MAIN_HASHES, 'main.py が基準版と異なります。上書きしません。SHA-256 ' + mh[:12])
    source = MAIN_HASHES.index(mh)
    require(hh == (HELPER_HASH if source else ''), '記事モジュールの状態が想定外です。上書きしません。')
    verify_articles(source, template)
    dest = int(action == 'apply')
    if action == 'check' or dest == source:
        report('API_CHECK_OK  記事2件を確認。変更なし。', flush=True)
        return
    home = Path.home().resolve(strict=True)
    directory_ok(home)
    safe = home/'.imnormal-api-backups'
    require(root != home and root not in home.parents and safe not in root.parents and safe != root,
            '退避先が配信元と重なっています。')
    backup = safe/REVISION
    plan = supervisor(root)
    report('記事を確認。再読込方法', plan[0], plan[1] if plan[0] in ('system','user') else '',flush=True)
    old = read_file(main)
    if dest:
        data = request(RAW+'main.py')[0]
        module = request(RAW+HELPER)[0]
        require(sha(data) == MAIN_HASHES[1] and sha(module) == HELPER_HASH,
                '記事の候補版がGitHubの内容と一致しません。')
        private_dir(safe)
        private_dir(backup)
        make_backup(root, backup, {'main.py': MAIN_HASHES})
    else:
        private_dir_check(safe)
        private_dir_check(backup)
        data = read_file(backup/'main.py')
        module = read_file(helper)
    require(sha(old) == mh and sha(data) == MAIN_HASHES[dest] and sha(module) == HELPER_HASH,
            '記事の保存内容を確認できません。')
    compile(data, 'main.py', 'exec')
    compile(module, HELPER, 'exec')
    require(supervisor(root) == plan and file_hash(main) == mh and file_hash(helper) == hh,
            '起動方法または記事ファイルが変わりました。')
    try:
        if dest:
            put_helper(helper, module)
        if plan[0] in ('system','user'):
            require(supervisor(root) == plan, '管理サービスが切り替わりました。')
        write_one(root,'main.py',data,source,dest,backup/'main.py')
        reload_app(plan,root)
        verify_articles(dest, template, wait=True)
        require(web_root() == root and file_hash(main) == MAIN_HASHES[dest] and file_hash(helper) == HELPER_HASH,
                '記事の配備後の照合に失敗しました。')
        if not dest:
            helper.unlink()
            sync_dir(helper.parent)
            if plan[0] == 'auto':
                time.sleep(2)
                verify_articles(0,template,wait=True)
    except BaseException:
        previous = {s: signal.signal(s,signal.SIG_IGN) for s in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
        try:
            if source and not file_hash(helper):
                put_helper(helper,module)
            if file_hash(main) == MAIN_HASHES[dest]:
                write_one(root,'main.py',old,dest,source,backup/'main.py')
                try:
                    reload_app(plan,root)
                except Exception:
                    report('復元時の再起動は未確認。元の配信を検査します。')
            if not source and file_hash(helper) == HELPER_HASH and file_hash(main) == mh:
                helper.unlink()
                sync_dir(helper.parent)
            require(file_hash(main) == mh and file_hash(helper) == hh, '記事の復元結果を確認できません。')
            if plan[0] == 'auto':
                time.sleep(2)
            verify_articles(source,template,wait=True)
            report('API_RESTORED  記事の変更前の状態を確認しました。')
        except BaseException:
            raise Stop('記事の復旧を確認できません。再実行せず退避と起動状態をご確認ください。')
        finally:
            for s, handler in previous.items():
                signal.signal(s,handler)
        raise
    report('API_OK  記事2件の変更を確認しました。')


def interrupted(signum, frame):
    raise Stop('処理を中断しました。')

if __name__=='__main__':
    report('実行環境', sys.platform, 'Python', sys.version.split()[0], flush=True)
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('--port', type=int, required=True, help='このホストで FastAPI が待ち受けているポート')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='記事2件の初期HTMLのメタ情報を更新')
    mode.add_argument('--rollback', action='store_true', help='退避した基準版に復元')
    args=parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('ポート番号を確認してください。')
    PORT=args.port
    for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
        signal.signal(sig,interrupted)
    try:
        run('apply' if args.apply else 'rollback' if args.rollback else 'check')
    except (Exception,KeyboardInterrupt) as exc:
        report('STOP ', str(exc) if isinstance(exc,Stop) else '照合・権限・通信を確認してください。 '+type(exc).__name__)
        sys.exit(1)
'''),
    ('release_guides.py', '66b5cfe5bf314bcf7e59ca6d5c773f2acd0c55ba9012acbb4e305cb8fe2afe64', r'''#!/usr/bin/env python3
"""Imnormal のガイド3記事を新設してから、ホームの案内を切り替える。Linux / Python 3.9 以上。
既定では確認だけ。--apply で対象を照合してから更新。--rollback で元の版へ戻す。
配信中プロセスと同じ一般ユーザー専用。root・sudo 不要。秘密鍵、AWS API、DB は使わない。
"""
import argparse
import fcntl
import hashlib
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REVISION = 'd17b04c833f78e0b7ef11acb2a02f57f5f53b95b'
MANIFEST = {
    "Home.html": [
        "1b361391b5b36249e20c69f85aec3a7d58627a01ba585c0c4fa1e1290e73c4c1",
        "4d8ebce0d85e96d6561637dd943aa898653307b0ddc5b54ce575ccea845a914f"
    ],
    "data/maker-to-consultant.html": [
        "",
        "8700a658c3e9ff98310f0c1546608c04042d47489b924ce3e8fe5798e433936b"
    ],
    "data/offer-interview-questions.html": [
        "",
        "78617df67f31750a34347b41a644f72b5e2b8ea6539a33d0429f6784c8bdba56"
    ],
    "data/salary-or-team.html": [
        "",
        "fbda1de8a998f76e17c9ecb0c52ce5c0a0d0d9439dc1ad839cc1b39e02cdd14d"
    ]
}
HOME = 'Home.html'
GUIDES = ('data/maker-to-consultant.html', 'data/salary-or-team.html', 'data/offer-interview-questions.html')
ORDER = GUIDES + (HOME,)
ALLOWED = frozenset(ORDER)
PORT = None
HOST = 'www.imnormal.jp'


def valid_manifest():
    if not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch('[a-f0-9]{40}', REVISION):
        return False
    for name, pair in MANIFEST.items():
        if not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]:
            return False
        if not isinstance(pair[1], str) or not re.fullmatch('[a-f0-9]{64}', pair[1]):
            return False
        expected = ('1b361391b5b36249e20c69f85aec3a7d58627a01ba585c0c4fa1e1290e73c4c1'
                    if name == HOME else '')
        if pair[0] != expected:
            return False
    return len({pair[1] for pair in MANIFEST.values()}) == len(ORDER)


RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024
PRESERVE_0775 = frozenset([HOME])

class Stop(Exception):
    pass

def report(*items, **kwargs):
    try:
        print(*items, **kwargs)
    except OSError:
        pass

def require(ok, why):
    if not ok:
        raise Stop(why)

def sha(payload):
    return hashlib.sha256(payload).hexdigest()

def private_group_directory(path, st):
    # 専用グループの 0775 は data だけで許可。他ユーザーや追加 ACL には拡張しない。
    if path.name != 'data' or stat.S_IMODE(st.st_mode) != 0o775 or st.st_gid != os.getegid():
        return False
    import grp
    import pwd
    try:
        user = pwd.getpwuid(os.geteuid())
        group = grp.getgrgid(st.st_gid)
        acl = set(os.listxattr(path, follow_symlinks=False))
        return (user.pw_gid == st.st_gid and group.gr_name == user.pw_name and
                set(group.gr_mem) <= {user.pw_name} and
                all(u.pw_uid == st.st_uid for u in pwd.getpwall() if u.pw_gid == st.st_gid) and
                not acl.intersection(('system.posix_acl_access', 'system.posix_acl_default')))
    except (KeyError, OSError):
        return False


def directory_ok(path):
    st = path.lstat()
    folder = path.name if path.name in ('data',) else '作業ディレクトリ'
    require(stat.S_ISDIR(st.st_mode) and path.resolve(strict=True) == path,
            folder + ' が実ディレクトリではありません。')
    require(st.st_uid == os.geteuid(),
            folder + ' の所有者が実行ユーザーと異なります。sudo で再実行しないでください。')
    require((not st.st_mode & 0o022 or private_group_directory(path, st)) and
            os.access(path, os.W_OK | os.X_OK),
            folder + ' の権限を確認してください。モード ' + format(stat.S_IMODE(st.st_mode),'04o'))

def web_root():
    # このホストの FastAPI の待ち受けに限定。環境変数やコマンドラインは出力しない。
    require(shutil.which('ss') is not None, '配信プロセスの確認に必要な ss がありません。')
    p = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True, timeout=8, text=True)
    require(p.returncode == 0, '待ち受けの確認に失敗しました。ss 終了コード ' + str(p.returncode))
    pids = set(re.findall(r'pid=(\d+)',p.stdout))
    require(pids, '配信プロセスを特定できません。Imnormal の実行ユーザーと待ち受けポートを確認してください。')
    roots = {Path('/proc',pid,'cwd').resolve(strict=True) for pid in pids}
    require(len(roots) == 1, '配信プロセスの作業場所を特定できません。')
    root = roots.pop()
    require((root/'main.py').is_file() and not (root/'main.py').is_symlink() and
            (root/'scripts/career_detail.py').is_file(), 'Imnormal の配信元を確認できません。')
    return root

def permissions(path):
    """更新・復元でアクセス範囲が変わらないことを比較する。"""
    st = path.lstat()
    acl_name = 'system.posix_acl_access'
    acl = (os.getxattr(path, acl_name, follow_symlinks=False)
           if acl_name in os.listxattr(path, follow_symlinks=False) else None)
    return st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), acl

def read_file(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    mode = stat.S_IMODE(st.st_mode)
    label = ' ' + path.name + ' モード ' + format(mode,'04o')
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, '所有者とリンクを保護するため、単独の通常ファイルだけを更新できます。' + label)
    require(st.st_uid == os.geteuid(), '所有者が実行ユーザーと異なります。sudo で再実行しないでください。' + label)
    require(st.st_size <= LIMIT, 'サイズ上限を超えています。' + label)
    # 元から 0775 の静的ファイルだけを同一権限で保存。退避・復元・一時コピーも同一条件。
    key = path.name
    legacy_file = mode == 0o775 and key in PRESERVE_0775
    require(legacy_file or mode == 0o664 or (mode & 0o7133) == 0,
            '対象外のファイル権限です。' + label)
    require(st.st_gid in {os.getegid(), *os.getgroups()}, '元の所有グループを維持できません。' + label)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        require('security.capability' not in os.listxattr(fd),
                '拡張権限付きのファイルは更新できません。' + label)
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    if legacy_file:
        require(sha(data) in MANIFEST[key] and b'\x00' not in data,
                '基準版または候補版に一致しない静的ファイルです。' + label)
        content = data.decode('utf-8-sig').lstrip()
        require(content and not content.startswith('#!') and
                (not key.endswith('.html') or content.lower().startswith('<!doctype html>')),
                '静的ファイルの形式が異なります。' + label)
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def inspect(root):
    states = {}
    for parent in {root} | {(root / name).parent for name in ORDER}:
        directory_ok(parent)
    unexpected = []
    blocked = []
    for name in ORDER:
        try:
            actual = file_hash(root/name)
        except Stop as exc:
            blocked.append(str(exc))
            continue
        except OSError as exc:
            blocked.append('照合できません。 ' + name + ' ' + type(exc).__name__)
            continue
        if actual not in MANIFEST[name]:
            unexpected.append(name)
        else:
            states[name] = MANIFEST[name].index(actual)
    if unexpected:
        blocked.append('基準版と異なるファイルあり。上書きしません。 ' + ', '.join(unexpected))
    require(not blocked, ' / '.join(blocked))
    return states

def request(url, local=False, expected=b'200'):
    field = '%{content_type}'
    cmd = ['curl','-q','--proto','=https','--noproxy','*','--silent',
           '--max-time','15','--connect-timeout','6','--max-filesize',str(LIMIT),
           '--header','Cache-Control: no-cache','-w','\n%{http_code} ' + field]
    if local:
        cmd.extend(['--resolve', HOST+':443:127.0.0.1'])
    # GETの一時障害だけを再試行。証明書エラーやファイル内容の不一致は再試行しない。
    origin = '配信元' if local else ('GitHub' if url.startswith(RAW) else '公開URL')
    delays = (0, 1, 2, 4) if origin == 'GitHub' else (0, 1)
    for delay in delays:
        if delay:
            time.sleep(delay)
        p = subprocess.run(cmd+[url],capture_output=True,timeout=18)
        content,sep,result = p.stdout.rpartition(b'\n')
        code = result[:3] if sep and result[:3].isdigit() else b'000'
        if p.returncode == 0 and code == expected:
            break
        if p.returncode not in (6,7,18,28,52,55,56) and not (
            p.returncode == 0 and code in (b'408',b'429',b'500',b'502',b'503',b'504')
        ):
            break
    require(p.returncode == 0 and sep and len(content)<=LIMIT and result.startswith(expected + b' '),
            origin + 'からHTTPSで取得できません。 ' + url.split('/')[2] + ' / ' + url.rsplit('/',1)[-1]
            + ' HTTP ' + code.decode('ascii') + ' curl ' + str(p.returncode))
    return content, result[4:].split(b';')[0].lower()

def candidate(name):
    content, _ = request(RAW+name)
    require(sha(content)==MANIFEST[name][1], 'GitHub の内容が候補版と異なります。 '+name)
    return content

def verify_pages(names, version, local):
    # HTTPS の通常経路と、127.0.0.1 への上書きによる配信元を別々に検証。
    for name in names:
        # 新規ページは既存のルートを奪わず、復元後に再び404になることも確認。
        for route in (('', HOME) if name == HOME else (name,)):
            url = 'https://' + HOST + '/' + route
            if not version and name in GUIDES:
                request(url, local, expected=b'404')
            else:
                content, mime = request(url, local)
                require(mime == b'text/html' and sha(content) == MANIFEST[name][version],
                        ('配信元' if local else '公開URL')+'が照合表と一致しません。 /'+route)


def smoke(version, local):
    verify_pages(ORDER, version, local)


def private_dir(path):
    path.mkdir(mode=0o700,exist_ok=True)
    private_dir_check(path)

def private_dir_check(path):
    directory_ok(path)
    require(not path.lstat().st_mode & 0o077, '退避先または一時ディレクトリの公開範囲を確認してください。')

def sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def make_backup(root, backup):
    path = backup / HOME
    current = root / HOME
    if not os.path.lexists(path):
        require(file_hash(current) == MANIFEST[HOME][0], '退避前にホームが変わりました。')
        with tempfile.TemporaryDirectory(dir=str(backup), prefix='.ui-update-') as stage:
            tmp = Path(stage) / HOME
            shutil.copy2(current, tmp, follow_symlinks=False)
            group = current.lstat().st_gid
            if tmp.lstat().st_gid != group:
                os.chown(tmp, -1, group, follow_symlinks=False)
            with tmp.open('rb') as source:
                os.fsync(source.fileno())
            os.link(tmp, path, follow_symlinks=False)
    require(file_hash(path) == MANIFEST[HOME][0] and permissions(current) == permissions(path),
            'ホーム退避用ファイルの照合に失敗しました。')
    for folder in (backup, backup.parent, backup.parent.parent):
        sync_dir(folder)


def receipt(backup, name):
    require(name in GUIDES, 'ガイド名を確認してください。')
    return backup / (Path(name).name + '.receipt')


def record(st):
    return ('%d %d\n' % (st.st_dev, st.st_ino)).encode('ascii')


def add_guide(root, backup, name, data):
    path = root / name
    directory_ok(path.parent)
    require(name in GUIDES and sha(data) == MANIFEST[name][1], 'ガイドを照合できません。')
    dest = receipt(backup, name)
    # 新規ファイルは同ディレクトリ内で用意し、移動時も既存パスを上書きしない。
    with tempfile.TemporaryDirectory(dir=str(path.parent), prefix='.ui-update-') as stage:
        private_dir_check(Path(stage))
        tmp = Path(stage) / path.name
        fd = os.open(tmp, os.O_EXCL | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fchmod(fd, 0o644)
            os.fsync(fd)
        require(file_hash(tmp) == MANIFEST[name][1] and permissions(tmp)[2:] == (0o644, None),
                'ガイドの権限または内容を確認できません。 ' + name)
        # 復元で同名の別ファイルを削除しないよう、作成した inode のみを記録。
        with tempfile.NamedTemporaryFile(dir=str(backup), delete=False) as marker:
            marker.write(record(tmp.lstat()))
            marker.flush()
            os.fsync(marker.fileno())
        try:
            os.replace(marker.name, dest)
            sync_dir(backup)
        finally:
            if os.path.lexists(marker.name):
                os.unlink(marker.name)
        os.link(tmp, path, follow_symlinks=False)
    sync_dir(path.parent)
    require(file_hash(path) == MANIFEST[name][1], '配置後のガイドを確認できません。 ' + name)


def verify_created(root, backup, name):
    path = root / name
    st = path.lstat()
    require(read_file(receipt(backup, name)) == record(st) and
            file_hash(path) == MANIFEST[name][1] and os.path.samestat(path.lstat(), st),
            '新規作成したファイルと一致しません。削除しません。 ' + name)


def write_one(root,name,data,source,dest,meta):
    path = root/name
    directory_ok(path.parent)
    require(sha(data)==MANIFEST[name][dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.ui-update-') as stage:
        private_dir_check(Path(stage))
        temp=Path(stage)/path.name
        fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            st=meta.lstat()
            if st.st_gid != os.fstat(f.fileno()).st_gid:
                os.fchown(f.fileno(), -1, st.st_gid)
            shutil.copystat(meta,temp,follow_symlinks=False)
            if dest == 1:
                os.utime(temp,None)
            os.fsync(f.fileno())
        require(permissions(temp)==permissions(meta)==permissions(path),
                '元の所有者・権限を維持できません。 '+name)
        require(file_hash(temp)==MANIFEST[name][dest] and file_hash(path)==MANIFEST[name][source],
                '配置直前の照合に失敗。 '+name)
        os.replace(temp,path)
    sync_dir(path.parent)

def rollback(root, backup):
    states = inspect(root)
    private_dir_check(backup.parent)
    private_dir_check(backup)
    old = backup / HOME
    require(file_hash(old) == MANIFEST[HOME][0], '元のホームを確認できません。')
    for guide in GUIDES:
        if states[guide]:
            verify_created(root, backup, guide)
    # ホームからのリンクを先に戻してから、新規作成した記事だけを削除する。
    if states[HOME]:
        write_one(root, HOME, read_file(old), 1, 0, old)
    for name in reversed(GUIDES):
        if states[name]:
            verify_created(root, backup, name)
            (root/name).unlink()
            sync_dir((root/name).parent)
    require(set(inspect(root).values()) == {0}, '復元後の照合に失敗。')


def recover(root,backup):
    previous = {sig:signal.signal(sig,signal.SIG_IGN)
                for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
    try:
        rollback(root,backup)
        report('RESTORED  元のホームとガイド設置前の状態を確認しました。',flush=True)
        smoke(0,True)
        smoke(0,False)
        report('ROLLBACK_OK  元の配信内容を確認しました。')
    except BaseException as exc:
        report('要確認  復元または復元後の配信を確認できません。退避を保持しています。', str(exc) if isinstance(exc,Stop) else type(exc).__name__)
        raise Stop('自動再実行を中止してください。')
    finally:
        for sig,old in previous.items():
            signal.signal(sig,old)

def deploy(root,backup,states):
    require(set(states.values())=={0},'新旧の混在を検出しました。配備を停止します。')
    report('基準版を確認。配信元と公開URLを照合しています。',flush=True)
    smoke(0,True)
    smoke(0,False)
    package={n:candidate(n) for n in ORDER}
    require(web_root()==root and inspect(root)==states,'配信元が変わりました。')
    make_backup(root,backup)
    require(inspect(root)==states,'退避後の照合に失敗。')
    report(f'画面{len(ORDER)}件の取得、照合、更新前の退避が完了。',flush=True)
    try:
        for name in GUIDES:
            add_guide(root, backup, name, package[name])
        for local in (True, False):
            verify_pages(GUIDES, 1, local)
        require(web_root() == root and inspect(root) == {n: int(n != HOME) for n in ORDER},
                'ホームの切り替え直前に配信元が変わりました。')
        write_one(root, HOME, package[HOME], 0, 1, backup / HOME)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    report(f'DEPLOY_OK  {REVISION[:7]}  {len(ORDER)}件のファイルと配信元・公開URLの確認が完了しました。')

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,9), 'この処理には Python 3.9 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(len(ORDER)==len(ALLOWED) and set(ORDER)==ALLOWED and valid_manifest(),'照合表が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        states=inspect(root)
        require(action in ('check','apply','rollback'), '操作が不正です。')
        report('Imnormal ' + REVISION[:7] + '  基準版',list(states.values()).count(0),'候補版',sum(states.values()),flush=True)
        if action=='check':
            require(len(set(states.values()))==1,'基準版と候補版が混在しています。')
            smoke(states[ORDER[0]],True)
            smoke(states[ORDER[0]],False)
            report('CHECK_OK  変更はありません。')
            return
        if action=='apply' and set(states.values())=={1}:
            smoke(1,True)
            smoke(1,False)
            report('ALREADY_OK  配備済み。変更はありません。')
            return
        if action=='rollback' and set(states.values())=={0}:
            report('BASE_OK  既に元の版です。')
            return
        home=Path.home().resolve(strict=True)
        directory_ok(home)
        safe=home/'.imnormal-guide-backups'
        require(root!=home and root not in home.parents and safe not in root.parents and safe != root,
                '退避先が配信元と重なっています。')
        backup=safe/REVISION
        if action=='rollback':
            private_dir_check(safe)
            private_dir_check(backup)
            recover(root,backup)
        else:
            private_dir(safe)
            private_dir(backup)
            deploy(root,backup,states)
    finally:
        os.close(handle)

def interrupted(signum, frame):
    raise Stop('処理を中断しました。')

if __name__=='__main__':
    report('実行環境', sys.platform, 'Python', sys.version.split()[0], flush=True)
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('--port', type=int, required=True, help='このホストで FastAPI が待ち受けているポート')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='基準版に一致した場合に画面だけを更新')
    mode.add_argument('--rollback', action='store_true', help='退避した基準版に復元')
    args=parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('ポート番号を確認してください。')
    PORT=args.port
    for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
        signal.signal(sig,interrupted)
    try:
        run('apply' if args.apply else 'rollback' if args.rollback else 'check')
    except (Exception,KeyboardInterrupt) as exc:
        report('STOP ', str(exc) if isinstance(exc,Stop) else '照合・権限・通信を確認してください。 '+type(exc).__name__)
        sys.exit(1)
'''),
)


if __name__=='__main__':
    main()
