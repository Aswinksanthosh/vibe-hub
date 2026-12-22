#!/usr/bin/env python3
"""Bazzite: save the instant replay with a controller button chord, also in Gaming Mode. Plain Python 3, no packages.

  Hold Select + Right stick click (R3) for 1 second  -> save the last 60 seconds
  Hold Select + Left stick click (L3) for 1 second   -> save the last 5 minutes
  Press the keyboard key F7 / F5 / F8 / F6 (Steam Input: L4 / L5 / R4 / R5 set to those keys) -> save the last 30 s / 60 s / 5 min / 10 min

It reads the controller straight from /dev/input (your user needs the 'input' group) and calls linux/replay-save.sh with a
FIXED length (60 or 300). Nothing else is run, nothing comes from outside.
  python3 linux/replay-pad.py          run (this is what the user service does)
  python3 linux/replay-pad.py --test   print every button press, to see which buttons your controller sends
"""
import os, re, select, struct, subprocess, sys, threading, time

EV_KEY = 1
BTN_SELECT, BTN_THUMBL, BTN_THUMBR = 314, 317, 318
ACTIONS = {BTN_THUMBR: '60', BTN_THUMBL: '300'}   # buttons held together with Select
KEYS = {65: '30', 63: '60', 66: '300', 64: '600'}   # KEY_F7, F5, F8, F6 (one press): the owner's L4, L5, R4, R5. Only 30, 60, 300 and 600 can ever be asked for.
HOLD = 1.0        # seconds the two buttons must be held together
COOLDOWN = 8.0    # seconds before another chord save is accepted
KEY_COOLDOWN = 3.0  # seconds before another key press is accepted
FMT = 'llHHi'     # struct input_event on 64-bit Linux
SIZE = struct.calcsize(FMT)
HERE = os.path.dirname(os.path.abspath(__file__))
SAVE = os.path.join(HERE, 'replay-save.sh')
SND = '/usr/share/sounds/freedesktop/stereo/'
SOUNDS = {'start': [SND + 'camera-shutter.oga', SND + 'message.oga'],   # the button press was recognised
          'done': [SND + 'complete.oga', SND + 'message-new-instant.oga'],  # the .mp4 exists
          'fail': [SND + 'dialog-warning.oga', SND + 'dialog-error.oga']}   # nothing was saved


class Chord:
    """Pure logic (tested without a controller): Select + R3/L3 held together for HOLD seconds fires once."""

    def __init__(self):
        self.down, self.fired, self.last = {}, set(), -COOLDOWN

    def event(self, code, value, now):
        if value == 1:
            self.down[code] = now
        elif value == 0:
            self.down.pop(code, None)
            self.fired.discard(code)

    def key(self, code, now):
        """A single key press (F5-F8): returns the length, unless a save was accepted a moment ago."""
        secs = KEYS.get(code)
        if secs and now - self.last >= KEY_COOLDOWN:
            self.last = now
            return secs
        return None

    def tick(self, now):
        if BTN_SELECT not in self.down:
            return None
        for btn, secs in ACTIONS.items():
            if btn in self.down and btn not in self.fired and now - max(self.down[BTN_SELECT], self.down[btn]) >= HOLD \
                    and now - self.last >= COOLDOWN:
                self.fired.add(btn)
                self.last = now
                return secs
        return None


def gamepads(path='/proc/bus/input/devices', broad=False, names=None):
    """Event files of every joystick/gamepad (the real controller, Steam's virtual one) and keyboard (Steam's virtual keyboard)."""
    out = []
    try:
        blocks = open(path, encoding='utf-8', errors='replace').read().split('\n\n')
    except OSError:
        return out
    for b in blocks:
        h = re.search(r'^H: Handlers=(.*)$', b, re.M)
        n = re.search(r'^N: Name="(.*)"', b, re.M)
        name = n.group(1) if n else ''
        # every joystick, and only the keyboards that belong to a controller (Steam's virtual keyboard): never the real keyboard,
        # the power/sleep buttons, the speaker or the laptop's hotkey devices
        if h and (re.search(r'\bjs\d+\b', h.group(1)) or (re.search(r'\bkbd\b', h.group(1)) and (broad or re.search(r'steam|valve|x-?box|gamepad|controller', name, re.I)))):
            m = re.search(r'\bevent(\d+)\b', h.group(1))
            if m:
                out.append('/dev/input/event' + m.group(1))
                if names is not None:
                    names['/dev/input/event' + m.group(1)] = name
    return out


def sound(kind='start'):
    for f in SOUNDS[kind]:
        if os.path.exists(f):
            for player in ('pw-play', 'paplay'):
                try:
                    subprocess.Popen([player, f], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return
                except OSError:
                    continue


def save(secs):
    def work():
        sound()
        try:
            r = subprocess.run(['bash', SAVE, secs], capture_output=True, text=True, timeout=40)
            print((r.stdout or r.stderr).strip().split('\n')[-1][:200] or 'done', flush=True)
            sound('done' if r.returncode == 0 else 'fail')
        except (OSError, subprocess.TimeoutExpired) as e:
            print('save failed:', e, flush=True)
            sound('fail')
    threading.Thread(target=work, daemon=True).start()


def main(test=False, seconds=0):
    chord, fds, nextscan, refused = Chord(), {}, 0.0, set()
    names = {}
    started = time.monotonic()
    while True:
        now = time.monotonic()
        if seconds and now - started >= seconds:
            print('check finished', flush=True)
            return
        if now >= nextscan:
            nextscan = now + 5
            # --test listens to every keyboard-like device too (not just the controller ones), so you can see which one sends the press
            for p in gamepads(broad=test, names=names):
                if p not in fds:
                    try:
                        fds[p] = os.open(p, os.O_RDONLY | os.O_NONBLOCK)
                        refused.discard(p)
                        print('listening to', p, '-', names.get(p, ''), flush=True)
                    except OSError as e:
                        if p not in refused:  # said once, not every 5 seconds
                            refused.add(p)
                            print('cannot open', p, '-', names.get(p, ''), '-', e.strerror, '(run linux/replay-pad-access.sh once in Konsole)', flush=True)
        if not fds:
            time.sleep(1)
            continue
        ready, _, _ = select.select(list(fds.values()), [], [], 0.1)
        for fd in ready:
            try:
                data = os.read(fd, SIZE * 32)
            except OSError:
                for p, v in list(fds.items()):
                    if v == fd:
                        os.close(fd)
                        del fds[p]
                continue
            for i in range(0, len(data) - SIZE + 1, SIZE):
                _s, _u, typ, code, val = struct.unpack(FMT, data[i:i + SIZE])
                if typ == EV_KEY:
                    if test and val == 1:
                        src = next((q for q, v in fds.items() if v == fd), '')
                        print('button pressed: code', code, 'from', src, names.get(src, ''), flush=True)
                    chord.event(code, val, time.monotonic())
                    if val == 1 and code in KEYS:
                        secs = chord.key(code, time.monotonic())
                        if secs and test:
                            print('(key would save the last', secs, 'seconds)', flush=True)
                        elif secs:
                            print('key pressed: saving the last', secs, 'seconds', flush=True)
                            save(secs)
        secs = chord.tick(time.monotonic())
        if secs and not test:
            print('chord held: saving the last', secs, 'seconds', flush=True)
            save(secs)
        elif secs and test:
            print('(chord would save the last', secs, 'seconds)', flush=True)


if __name__ == '__main__':
    try:
        secs = 0
        if '--seconds' in sys.argv:
            try:
                secs = max(1, min(60, int(sys.argv[sys.argv.index('--seconds') + 1])))
            except (ValueError, IndexError):
                secs = 20
        main(test='--test' in sys.argv, seconds=secs)
    except KeyboardInterrupt:
        pass
