# walks through the real app on an Android phone (emulator) as a person would, with pictures of every step
import html, json, os, re, subprocess, sys, time, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); SHARE = re.search(r'"share":"([^"]+)"', open(sys.argv[2]).read()).group(1); n = 0; bad = []
def adb(*a): return subprocess.run(['adb', *a], capture_output=True, timeout=60).stdout
def sh(c): return adb('shell', c).decode(errors='replace')
def nodes():
    sh('rm -f /sdcard/w.xml; uiautomator dump /sdcard/w.xml'); x = adb('exec-out', 'cat', '/sdcard/w.xml').decode(errors='replace'); out = []
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: html.unescape(re.search(rf' {k}="([^"]*)"', m.group(0)).group(1)); b = [int(v) for v in re.findall(r'\d+', g('bounds'))]
        if len(b) == 4 and b[2] > b[0] and b[3] > b[1]: out.append(dict(t=g('text'), d=g('content-desc'), c=g('class'), p=g('package'), b=b))
    return out
def look(want, wait=15):
    end = time.time() + wait
    while True:
        l = nodes(); exact = [q for q in l if want in (q['t'], q['d'])]; hit = exact or [q for q in l if want in q['t'] or want in q['d']]
        if hit: return hit[-1]
        if time.time() > end: raise Exception(f'"{want}" is not on the screen')
def spot(q): b = q['b']; sh(f'input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}'); time.sleep(0.9)
def tap(w): spot(look(w))
def swipe(): sh('input swipe 500 1500 500 700 250'); time.sleep(0.8)
def write(field, text): tap(field); sh("input text '" + text.replace(' ', '%s') + "'"); time.sleep(0.6)
def shot(name):
    global n; n += 1; open(f'{OUT}/{n:02d}-{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
def crashed():
    l = adb('logcat', '-d', '-s', 'AndroidRuntime:E', 'ReactNativeJS:E').decode(errors='replace'); return [x for x in l.split('\n') if 'FATAL' in x or 'ReactNativeJS' in x]
def step(name, f):
    try: f(); shot(name); print('ok  ', name, flush=True)
    except Exception as e: shot('FAIL-' + name); bad.append(name); print('FAIL', name, str(e)[:300], flush=True)
def start(*extra): sh('am start -W -n com.smartsplit.app/.MainActivity ' + ' '.join(extra))
def other_app(why):
    time.sleep(3); top = sh('dumpsys activity activities | grep -m1 -i ResumedActivity')
    if 'com.smartsplit.app' in top: raise Exception(why + ' did not open')
    shot('phone-' + why.replace(' ', '-')); sh('input keyevent 4'); time.sleep(1.5)
def google(): tap('Continue with Google'); other_app('google'); look('was not finished')
def code(): return json.loads(urllib.request.urlopen('http://127.0.0.1:3222/_code/bhanu@gmail.com').read())
def login():
    old = code(); write('you@gmail.com', 'bhanu@gmail.com'); tap('Continue')
    for _ in range(20):
        if code() != old: break
        time.sleep(1)
    time.sleep(4); shot('code') # this page counts down every second, and uiautomator cannot read a page that never rests
    sh('input text ' + code()); look('Who you owe', 30)
def add():
    tap('Add an expense'); [tap(k) for k in '450']; tap('Who with?'); tap('Goa trip'); sh('settings put secure show_ime_with_hard_keyboard 1'); write('Dinner, cab, rent', 'Cab to the airport'); look('Category filled in'); shot('amount')
    sh('input keyevent 66; settings put secure show_ime_with_hard_keyboard 0'); look('Who shares it?')
    tap('Photo'); tap('Choose from your photos'); other_app('photo picker')
    if [q for q in nodes() if q['t'] == 'Choose from your photos']: sh('input keyevent 4'); time.sleep(1)
    look('Save expense'); tap('Save expense'); look('Cab to the airport added')
def expense():
    start('-S'); look('Hi Bhanu', 25); tap('Groups'); tap('Goa trip'); tap('Hotel, 2 nights'); look('You borrowed'); shot('expense'); write('Write a note', 'Yes it does'); tap('Send'); look('Yes it does')
def share(): tap('Share expense'); tap('Other apps'); other_app('share sheet')
def copy(): sh('input keyevent 4') if not [q for q in nodes() if q['d'] == 'Share expense'] else None; tap('Share expense'); tap('Copy link'); look('opied')
def settle(): start('-S'); look('Who you owe', 25); tap('Record'); look('How did you pay?'); shot('record'); tap('Record ₹'); look('settled up')
def export(): start('-S'); look('Hi Bhanu', 25); tap('Groups'); tap('Goa trip'); tap('Group settings'); swipe(); swipe(); tap('Export to a spreadsheet'); tap('Save or share the file'); other_app('file share')
def dark():
    start('-S'); look('Hi Bhanu', 25); tap('Profile'); look('Your share in'); swipe(); spot([x for x in nodes() if x['c'].endswith('Switch')][-1]); shot('dark-profile'); start('-S'); look('Hi Bhanu', 25)
def link(): start('-S'); look('Hi Bhanu', 25); sh(f'am start -a android.intent.action.VIEW -d smartsplit:/{SHARE}'); look('Hotel, 2 nights', 25)
def offline():
    subprocess.run(['adb', 'reverse', '--remove-all']); start('-S'); look('Hi Bhanu', 25); look('No internet'); shot('offline-home'); tap('Groups'); look('Goa trip'); adb('reverse', 'tcp:3222', 'tcp:3222')
adb('logcat', '-c'); start(); step('login-page', lambda: look('Spend together', 60))
for name, f in [('google-cancelled', google), ('home', login), ('added', add), ('note', expense), ('share', share), ('link-copied', copy), ('settled', settle), ('export', export), ('dark-home', dark), ('link-opened', link), ('offline', offline)]: step(name, f)
c = crashed(); print('\n'.join(c[:20])); open(f'{OUT}/log.txt', 'wb').write(adb('logcat', '-d', '-t', '3000')); print(n, 'pictures;', 'failed: ' + ', '.join(bad) if bad else 'all steps passed')
sys.exit(1 if bad or c else 0)
