'use strict'
// Console helpers: say in plain words what went wrong, and make a copy of the output that is safe to send to Claude
// (names, addresses and keys removed). Pure text functions: no page access, so they can be tested on their own.

const C_HINTS = [
  [/access is denied|requires elevation|run as administrator|permission denied|operation not permitted/i, 'Windows said no: this needs administrator rights. Switch to Admin at the top (it asks for your PIN).'],
  [/is not recognized as an internal or external command|command not found/i, 'The laptop does not know that command. Check the spelling, or the program is not installed. PowerShell commands need to start with: powershell -NoProfile -Command "..."'],
  [/cannot find the path|no such file or directory|cannot find the file/i, 'A folder or file in the command does not exist. Check the path.'],
  [/not a git repository/i, 'This folder is not a Git project. Pick another folder above the command box.'],
  [/could not resolve host|temporary failure in name resolution|network is unreachable|timed out|unable to access/i, 'No internet or no Tailscale connection. Check the laptop is online and try again.'],
  [/device or resource busy|being used by another process|target is busy/i, 'Something else is using it. Close the program that uses it, then try again.'],
  [/read-only file system/i, 'The drive is mounted read-only. It needs to be unmounted and mounted again with write access.'],
  [/no space left on device|not enough space on the disk|disk is full/i, 'The disk is full. Free some space first.'],
  [/running scripts is disabled|execution of scripts is disabled|execution policy/i, 'PowerShell blocks scripts. Run it as: powershell -ExecutionPolicy Bypass -File script.ps1'],
  [/merge conflict|not possible to fast-forward|diverged/i, 'Git found changes on both sides. Nothing was overwritten. Send the output to Claude to sort it out.'],
]

function cHintFor(status, code, out) {
  if (status === 'stopped') return 'You stopped it before it finished.'
  if (status === 'error') return 'The laptop could not start it. Check the command and the folder.'
  const text = String(out || '')
  for (const [re, say] of C_HINTS) if (re.test(text)) return say
  if (code === 0) return ''
  return `It stopped with an error (exit code ${code}). Tap "Copy for Claude" and send it to me.`
}

function cRedact(text) {
  return String(text ?? '')
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s"']+/gi, '$1<user>')
    .replace(/(\/(?:home|Users)\/)[^/\s"']+/g, '$1<user>')
    .replace(/([?&]k=)[^&\s"']+/gi, '$1<key>')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1<key>')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/g, '<key>')
    .replace(/\b[0-9a-f]{32,}\b/gi, '<key>')
    .replace(/\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g, '<tailscale-ip>')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net\b/gi, '<laptop>.ts.net')
    .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, '<email>')
}

function cClaudeText(command, status, code, seconds, out) {
  const lines = cRedact(out).split('\n')
  const tail = lines.slice(-150).join('\n').slice(-12000)
  const result = status === 'done' ? `exit code ${code} after ${seconds}s` : status
  return `Command (Windows laptop, Vibe Hub Console):\n${cRedact(command)}\n\nResult: ${result}\n\nOutput (last lines, private details removed):\n${tail}\n`
}
