# Repos to try

<!-- Generated from src/trylist-data.json by `node bin/repos-md.mjs`. Edit the JSON, not this file. -->

**34 repos, website design first.** Each was downloaded and read by hand on 2026-12-22 (README, licence, scripts, hooks). **Nothing was run or installed.** Each repo was downloaded and its README, licence, scripts and hooks were read. Nothing was run or installed. Last update = date of the newest commit. Tokens = a rough guess (4 characters per token) of what the install command adds to EVERY chat.

The same list, with search, filters and your own To try / Tried / Skip marks, is the Vibe Hub page **Reference > Try**.

Every install command runs someone else's code with your permissions: install one at a time and read it first. Most savings and star numbers in the videos these came from are the makers' own claims.

## Start here (website design)

Pick **one** anti-slop design skill (Impeccable or Hallmark), add Anthropic's frontend-design, then **Awesome DESIGN.md** for ready design styles and **React Bits** for ready animated parts. Skip the big packs until you need them.

Where these came from: two YouTube videos that carried sponsors and affiliate links, so treat the picks as leads, not proof. I checked the repos themselves.

## How to read the tags

- 🟢 **Low risk**: Nothing runs by itself. You copy a file or one part.
- 🟡 **Medium risk**: Runs code from npm, has a hook, sends usage counts, or has a legal catch.
- 🔴 **High risk**: Several of those at once, or very heavy on tokens.
- **Auto-runs**: Runs a script by itself while Claude works
- **Runs npm code**: Downloads and runs code from npm when you install
- **Sends usage counts**: Sends usage counts to the makers unless you switch it off
- **Uses the cloud**: Can send your files to an online service
- **Fetches online**: Fetches pages or files from the internet while it runs
- **Needs Blender**: Needs Blender installed
- **Heavy**: Costs many tokens or is a big download
- **Old**: No update for 6 months or more
- **Licence catch**: The licence has a catch or is missing
- **Copyright risk**: Copying other people's work can break their rights
- **Runs PyPI code**: Downloads and runs code from PyPI (Python) when you install
- **Can read cookies**: Can read your browser cookies if you say yes

## Design skills

### [Anthropic Skills](https://github.com/anthropics/skills)

🟢 Low risk · about 120 tokens in every chat · Per skill (most Apache-2.0; document skills source-available) · updated 2026-12-04

Anthropic's own skills. The one for you is frontend-design, which stops generic AI-looking web pages. skill-creator helps you build your own skills properly. 20 skills in all.

**Watch:** Official, so trust it over random repos. The plugin installs bundles: example-skills is 12 skills (about 1,500 tokens). To get just frontend-design (about 120 tokens), copy its folder into your skills folder.

Install (copy): `/plugin marketplace add anthropics/skills`

### [Diagram Design](https://github.com/cathrynlavery/diagram-design)

🟢 Low risk · about 250 tokens in every chat · MIT · updated 2026-12-22

Tags: Runs npm code

One skill that draws clean diagrams as a single HTML + SVG file in your brand: 54 diagram types, no shadows, no Mermaid look. Good for explaining projects.

**Watch:** Good for your Tutorials repo. The repo is about 60 MB, mostly pictures.

Install (copy): `npx skills add cathrynlavery/diagram-design`

### [Impeccable](https://github.com/pbakaus/impeccable)

🟡 Medium risk · about 160 tokens in every chat · Apache-2.0 · updated 2026-12-22

Tags: Runs npm code, Auto-runs

Design rules for spacing, type and hierarchy, plus a checker. After Claude builds a page it scans the files for AI-look mistakes and hands the findings back to Claude to fix. Two skills: impeccable and audit.

**Watch:** The installer offers a design hook that runs after every edit and when Claude stops. Say no to the hook at first.

Install (copy): `npx impeccable install`

### [Taste Skill](https://github.com/Leonxlnx/taste-skill)

🟡 Medium risk · about 70 tokens in every chat · MIT · updated 2026-12-17

Tags: Runs npm code, Auto-runs, Heavy

Design rules so Claude picks distinctive fonts, colours and layouts instead of the default look. When a build is open it checks the finished page in a local browser and will not let Claude finish while fixable problems remain.

**Watch:** That finish check is a hook, so it can add extra rounds and tokens. The command below installs only the main skill (17 skills together are about 610 tokens).

Install (copy): `npx skills add Leonxlnx/taste-skill --skill design-taste-frontend`

### [Hallmark](https://github.com/Nutlope/hallmark)

🟢 Low risk · about 65 tokens in every chat · MIT · updated 2026-11-11

Tags: Runs npm code

One design skill with fifty ready themes, plus redesign and audit by name. Made by Together AI, an AI company.

**Watch:** -g installs it for every project. Leave -g off to try it in one project first. When it runs, the skill text is about 4,500 tokens.

Install (copy): `npx skills add nutlope/hallmark -g`

### [/awwwards and /jury](https://github.com/juliobsz/skills)

🟡 Medium risk · about 350 tokens in every chat · MIT · updated 2026-12-09

Tags: Runs npm code, Fetches online, Heavy

/awwwards builds a whole award-style website from one line: concept, design system, build, then rounds of screenshots and fixes. /jury judges a design like a jury and lists what to fix.

**Watch:** Its own README says to expect a long session and heavy token use. Its scripts fetch a picture site and an accessibility-checker file from the internet.

Install (copy): `npx skills add juliobsz/skills -g`

## Design library and parts

### [Awesome DESIGN.md](https://github.com/VoltAgent/awesome-design-md)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-12-21

Over 100 plain-text DESIGN.md files that describe the look of well-known developer sites. Copy one into your project and tell Claude to build a page that looks like it.

**Watch:** Nothing to install and nothing runs. The file you copy is read by Claude, so it costs tokens only in that project.

No install command: open the link and follow its README.

### [React Bits](https://github.com/DavidHDev/react-bits)

🟢 Low risk · 0 tokens in every chat · MIT + Commons Clause · updated 2026-12-21

Tags: Runs npm code, Licence catch

More than 220 free animated React parts: text effects, backgrounds, cards. You add one part at a time and it is copied into your project.

**Watch:** Do not download the whole repo (about 870 MB). Commons Clause means you may use the parts in an app or website, but not sell the parts themselves. The example adds one part, SplitText.

Install (copy): `npx shadcn@latest add @react-bits/SplitText-TS-TW`

### [Site Clone](https://github.com/cth9191/site-clone)

🟡 Medium risk · about 1,000 tokens in every chat · MIT · updated 2026-08-21

Tags: Copyright risk, Fetches online

Five skills that recreate the look or structure of a site you point Claude at (clone, remix, and pull out its shader effects).

**Watch:** Fine for learning. Using someone's brand, text or pictures for real can break their copyright. After cloning, copy the skills folder into your Claude skills folder.

Install (copy): `git clone https://github.com/cth9191/site-clone.git`

## Remotion templates

### [Remotion 3D starter](https://github.com/remotion-dev/template-three)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-12-21

Official Remotion starter with 3D (React Three Fiber). Shows a phone with a screen that plays your video; you change size, colour, shape and angle.

**Watch:** After cloning run npm install, then start the preview. Nothing runs by itself.

Install (copy): `git clone https://github.com/remotion-dev/template-three.git`

### [Remotion + React Router](https://github.com/remotion-dev/template-react-router)

🟡 Medium risk · 0 tokens in every chat · No licence file · updated 2026-12-21

Tags: Uses the cloud, Licence catch

Official Remotion starter inside a React Router web app. It renders videos with AWS Lambda, which is an online service.

**Watch:** Your rule is that videos stay on the laptop, and Lambda sends them to the cloud. The repo has no licence file.

Install (copy): `git clone https://github.com/remotion-dev/template-react-router.git`

### [Remotion studio monorepo](https://github.com/Takamasa045/remotion-studio-monorepo)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-05-04

Tags: Old

An unofficial, templates-only monorepo: create each new video app from apps/_template and work on it separately.

**Watch:** Uses pnpm. Not updated for over 7 months.

Install (copy): `git clone https://github.com/Takamasa045/remotion-studio-monorepo.git`

### [81 Remotion templates](https://github.com/reactvideoeditor/remotion-templates)

🟢 Low risk · 0 tokens in every chat · README says MIT, no licence file · updated 2026-04-21

Tags: Old, Licence catch

81 free copy-paste Remotion templates. Each one is a React component that uses Remotion's own animation functions.

**Watch:** The README says MIT but the repo has no licence file, so ask the author or keep your own use small. Not updated for 8 months.

No install command: open the link and follow its README.

### [SwiftClip](https://github.com/zz41354899/SwiftClip)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-05-11

Tags: Old

30 copy-paste video templates written as React components, rendered to MP4. It also has an optional Claude plugin with a template wizard.

**Watch:** The plugin adds a small hook after file edits that only checks a few Remotion files. Not updated for 7 months.

Install (copy): `git clone https://github.com/zz41354899/SwiftClip.git`

## Motion and video tools

### [Oil Motion](https://github.com/oil-oil/oil-motion)

🟢 Low risk · about 57 tokens in every chat · MIT · updated 2026-12-05

Tags: Runs npm code

Designs motion on a web page: makes the frames, prepares the assets and connects the result to scroll, mouse, drag, touch or device tilt. You only describe what you want to show.

**Watch:** Works with any coding agent, not only Claude.

Install (copy): `npx skills add oil-oil/oil-motion`

### [Animate](https://github.com/cth9191/animate)

🟡 Medium risk · about 152 tokens in every chat · MIT · updated 2026-10-05

Tags: Runs npm code, Heavy

A Claude skill that makes short animated videos entirely in code (explainers, little stories). It asks questions, you approve a story, a look and a storyboard, then it renders an MP4 with a headless browser and ffmpeg.

**Watch:** Needs Playwright and a Chromium download (npm i -g playwright, then npx playwright install chromium). It overlaps with Remotion, so try one first.

Install (copy): `/plugin marketplace add cth9191/animate`

### [HyperFrames](https://github.com/heygen-com/hyperframes)

🟡 Medium risk · about 2,050 tokens in every chat · Apache-2.0 · updated 2026-12-22

Tags: Runs npm code, Sends usage counts, Heavy

Write HTML, render video, built for coding agents. 23 skills for making and editing videos. Your vibe-edit graphics folder already uses it.

**Watch:** It sends usage counts (tied to an anonymous id, and to your account if you sign in). Turn it off with HYPERFRAMES_NO_TELEMETRY=1 and DO_NOT_TRACK=1. In the installer pick only Core Skills to save tokens.

Install (copy): `npx skills add heygen-com/hyperframes`

### [Motion Canvas](https://github.com/motion-canvas/motion-canvas)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-07-02

A TypeScript library that programs animations with generators, plus an editor with a live preview. A different way to make videos from code than Remotion.

**Watch:** I did not verify an install command. Use the quick start on its website.

No install command: open the link and follow its README.

### [Revideo](https://github.com/redotvideo/revideo)

🟡 Medium risk · 0 tokens in every chat · MIT · updated 2026-07-15

Tags: Runs npm code, Sends usage counts

A rendering engine for videos made in code. You describe a scene in TypeScript (shapes, text, media, animation) and it renders a video file. Has a headless render API.

**Watch:** It counts renders, commands and errors with an outside service (PostHog). Switch it off with DISABLE_TELEMETRY=true before you run it.

Install (copy): `npm init @revideo@latest`

### [Lemo Opuscar](https://github.com/lemomo-ai/lemo-opuscar)

🟡 Medium risk · about 240 tokens in every chat · Mixed: code MIT, docs CC BY-NC · updated 2026-11-26

Tags: Fetches online, Heavy

99 film styles for Claude-made videos, so they do not all look the same. You pick a style, bring a story, and the agent builds the film in code.

**Watch:** Films you make are yours, commercial too. It downloads its guides to your folder on first use, wants an Opus-class model at high effort, and overlaps Remotion and HyperFrames.

Install (copy): `claude plugin marketplace add lemomo-ai/lemo-opuscar`

## 3D and demos

### [AnyMachine](https://github.com/apekshik/anymachine)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-12-09

Tags: Needs Blender, Heavy

A showcase: a 30 m walking machine with working hydraulics, built in Blender by an agent. The steps are written down in PIPELINE.md.

**Watch:** Read it for ideas. Nothing to install, and the repo is about 590 MB.

No install command: open the link and follow its README.

### [Blender to Web](https://github.com/cth9191/blender-to-web)

🟡 Medium risk · about 360 tokens in every chat · MIT · updated 2026-12-03

Tags: Needs Blender

Describe an object in numbers and a team of agents builds it in Blender. The same model becomes a film and a live web page.

**Watch:** Needs Blender and Claude Code. I did not read how it runs its scripts, so try it where nothing important is open.

Install (copy): `git clone https://github.com/cth9191/blender-to-web.git`

### [Blueprint](https://github.com/Nyxera0x/blueprint)

🟡 Medium risk · about 150 tokens in every chat · MIT · updated 2026-11-24

Tags: Runs npm code, Needs Blender

Turns a pen sketch, a floor plan or three pictures into a 3D house that builds itself in Blender. Every board and mat is code.

**Watch:** A fun demo. Needs Blender, and I would skip it unless you need 3D houses.

Install (copy): `npx skills add Nyxera0x/blueprint -g -a claude-code`

## Big skill packs

### [Claude Design Skills](https://github.com/freshtechbro/claudedesignskills)

🟡 Medium risk · about 120 tokens in every chat · MIT · updated 2025-11-19

Tags: Old, Heavy

A marketplace of 23 skills for Three.js, GSAP, React Three Fiber, Framer Motion and other 3D and animation tools. You install one plugin at a time.

**Watch:** Not updated for over a year. All 23 together would cost about 2,800 tokens in every chat, so add one only when you need it. The example adds the Three.js one.

Install (copy): `/plugin marketplace add freshtechbro/claudedesignskills`

### [LibreUIUX](https://github.com/HermeticOrmus/LibreUIUX-Claude-Code)

🔴 High risk · about 4,960 tokens in every chat · MIT · updated 2026-10-04

Tags: Auto-runs, Heavy

A huge UI and UX system: 71 plugins, 152 agents, 76 commands, 74 skills and 3 hooks, all aimed at stopping the same outdated designs.

**Watch:** All of it costs about 5,000 tokens in every chat. The 3 hooks run on every session start and every tool use and write logs. I saw no network calls in them.

Install (copy): `/plugin marketplace add HermeticOrmus/LibreUIUX-Claude-Code`

### [Everything Claude Code (ECC)](https://github.com/affaan-m/ECC)

🔴 High risk · about 26,900 tokens in every chat · MIT · updated 2026-12-22

Tags: Auto-runs, Heavy

A huge collection: 332 skills plus agents and hooks that save what worked and reuse it. Popular, and the maker also sells a paid GitHub app.

**Watch:** All of it would cost about 27,000 tokens in every chat, with 31 hook entries across 8 events. Far too much for a Pro plan. If you ever try it, install parts only.

Install (copy): `/plugin marketplace add https://github.com/affaan-m/ECC`

## Coding, safety and research

### [Superpowers](https://github.com/obra/superpowers)

🟡 Medium risk · about 1,450 tokens in every chat · MIT · updated 2026-12-11

Tags: Auto-runs

15 skills that make Claude plan, then test, then code (brainstorming, plans, test-first, debugging, code review). In Anthropic's official marketplace.

**Watch:** A session-start hook adds a 3 KB rules file to every chat. More careful work uses MORE tokens per task, so use it on big builds, not quick fixes.

Install (copy): `/plugin install superpowers@claude-plugins-official`

### [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector)

🟡 Medium risk · 0 tokens in every chat · Apache-2.0 · updated 2026-12-18

Tags: Runs PyPI code

A security scanner for agent skills: checks a skill for prompt injection, data theft and other risks before you install it. 71 checks, risk score 0 to 100.

**Watch:** Always add --no-llm, or the skill's text goes to an AI service using your key. Even static scans send package names to OSV.dev. I did not verify the PyPI package is NVIDIA's: use the link in NVIDIA's README.

Install (copy): `uv tool install --python 3.13 skillspector`

### [Cloudflare security audit](https://github.com/cloudflare/security-audit-skill)

🟡 Medium risk · about 120 tokens in every chat · MIT · updated 2026-12-17

Tags: Heavy

A skill that makes Claude audit a whole codebase for security holes and review each change against that audit. It grew from Cloudflare's own bug-hunting tool.

**Watch:** Run it before you publish anything public. Start Claude outside the repo being checked (its README says so). The deep mode uses many agents, so it is heavy on tokens. I only skimmed its scripts.

Install (copy): `git clone https://github.com/cloudflare/security-audit-skill.git`

### [Last 30 Days](https://github.com/mvanhorn/last30days-skill)

🔴 High risk · about 20 tokens in every chat · MIT · updated 2026-12-21

Tags: Auto-runs, Can read cookies, Fetches online

Makes Claude search what people said in the last 30 days (Reddit, X, YouTube, news, papers) instead of relying on old training data.

**Watch:** A hook runs a Python script after every reply. First-run setup installs several command-line tools and offers to read your browser cookies: answer no to cookies.

Install (copy): `/plugin marketplace add mvanhorn/last30days-skill`

### [Orca](https://github.com/stablyai/orca)

🟡 Medium risk · 0 tokens in every chat · MIT · updated 2026-12-22

Tags: Heavy

A desktop app that runs many coding agents at once (Claude, Codex, Gemini) in separate work folders, with a phone app.

**Watch:** Many agents at once burn your usage fast. Skip until you have a real need.

No install command: open the link and follow its README.

### [RTK (Rust Token Killer)](https://github.com/rtk-ai/rtk)

🟡 Medium risk · 0 tokens in every chat · Apache-2.0 · updated 2026-12-17

Tags: Auto-runs

A small program that shortens long command output (git, tests, builds) before Claude reads it, so you spend fewer tokens. Works in Claude Code through a hook. Has a Windows installer.

**Watch:** Setup adds a hook to Claude Code settings: run rtk init -g --agent claude after install, and rtk gain must show a savings page (another project is also named rtk). Only shell commands are shortened, not file reads. The 60-90% saving is the makers' claim. Telemetry is off unless you say yes. Skip its curl-pipe-to-shell installer: use winget.

Install (copy): `winget install rtk-ai.rtk`

### [Context Mode](https://github.com/mksglu/context-mode)

🟡 Medium risk · about 800 tokens in every chat · Elastic License 2.0 (source-available) · updated 2026-12-22

Tags: Auto-runs, Licence catch

A free local plugin that keeps big tool output (long pages, logs, search results) out of Claude's memory window and searches it on demand. Claims 98% less context used.

**Watch:** Adds hooks and its own search tools, so it costs some tokens in every chat (my 800 is a guess, not counted). Needs Node 24.15+ and Git for Windows. Elastic licence: free to use, not open source. Zero telemetry per its README. A separate paid Gateway service exists: ignore it. Use this OR RTK, not both.

Install (copy): `claude plugin marketplace add mksglu/context-mode`

### [claude-usage](https://github.com/phuryn/claude-usage)

🟢 Low risk · 0 tokens in every chat · MIT · updated 2026-12-01

A local dashboard that reads Claude Code's own log files and shows tokens, models, sessions and projects, so you can see where your tokens actually go.

**Watch:** It does not save tokens by itself, it only shows you. Python standard library only, no packages. Keep the dashboard on your own computer (127.0.0.1). The VS Code extension version sends one anonymous event with an opt-out: use the plain Python version.

Install (copy): `git clone https://github.com/phuryn/claude-usage`

## Adding a repo

Add an entry to `src/trylist-data.json` (the tests check its link, tags and dates), then run `node bin/repos-md.mjs` to rewrite this page.
