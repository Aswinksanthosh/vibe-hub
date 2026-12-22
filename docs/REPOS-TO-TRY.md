# Repos to try later

Saved from a YouTube video about better web design with Claude Code (16 Dec). The notes come from a summary of that video. **Nobody has opened or tested these repos yet (unverified)**, so read each README before installing anything. Most need Claude Code, which needs a paid Claude plan. Run them in Desktop mode, not Gaming Mode.

## Start here (web design)
Pick **one** anti-slop skill, then add the design library and the parts library.

| Step | Repo | Why |
|---|---|---|
| 1 | Impeccable **or** Hallmark (below) | Stops Claude making generic layouts |
| 2 | Awesome DESIGN.md | Ready design styles Claude can follow |
| 3 | React Bits | Ready animated parts, so Claude does not invent weak animations |

## 1. Anti-slop design skills
Install one, then prompt Claude as usual. Output looks designed instead of templated.
- **Impeccable**: design rules for spacing, type and hierarchy. https://github.com/pbakaus/impeccable
- **Taste Skill**: better colour and font pairing, less default look. https://github.com/Leonxlnx/taste-skill
- **Hallmark**: checks Claude's output against design principles. https://github.com/Nutlope/hallmark

## 2. Design review
- **/awwwards and /jury**: one command pushes toward award-site quality, the other judges your design like a jury and lists what to fix. https://github.com/juliobsz/skills

## 3. Copy and components
- **Awesome DESIGN.md**: a library of design systems from famous sites, written as instructions. Pick a style, Claude builds in it. https://github.com/VoltAgent/awesome-design-md
- **React Bits**: 200+ animated React parts (text effects, backgrounds, cards). https://github.com/DavidHDev/react-bits
- **Site Clone**: point Claude at a site you like and it recreates the design. Fine for learning; copying a brand for commercial use is risky. https://github.com/cth9191/site-clone

## 4. Motion and 3D (demos, skip unless needed)
- **Oil Motion**: smooth page animation. https://github.com/oil-oil/oil-motion
- **Animate**: adds animation to existing pages. https://github.com/cth9191/animate
- **AnyMachine**: interactive machine / 3D-style web experiences. https://github.com/apekshik/anymachine
- **Blender to Web**: put a Blender 3D model on a website. https://github.com/cth9191/blender-to-web
- **Blueprint**: sketch a floor plan, get a 3D house. https://github.com/Nyxera0x/blueprint

## 5. Remotion templates (found 2026-12-22 by web search, repos not opened: check licence and activity first)
- Official: https://remotion.dev/templates (Hello World, React Three Fiber, React Router, Next.js editor). Resources page: https://www.remotion.dev/docs/resources
- https://github.com/remotion-dev/template-three (official 3D starter), https://github.com/remotion-dev/template-react-router (official, with Lambda).
- https://github.com/Takamasa045/remotion-studio-monorepo (MIT, templates only, unofficial).
- https://github.com/reactvideoeditor/remotion-templates (copy-paste components), SwiftClip (30 copy-paste compositions), Onda (70 components, 18 transitions).
- The paid "Editor Starter" has its own licence: not needed.

## 6. Motion graphics tools besides Remotion (read licences: Remotion is source-available, free for small teams)
- https://github.com/motion-canvas/motion-canvas (TypeScript, live preview), https://github.com/redotvideo/revideo (fork of it, renders parameterised videos; has anonymous render counting, switch it off).
- https://github.com/heygen-com/hyperframes (HTML video, Apache 2.0). Already used in the vibe-edit graphics folder.

## 7. More Claude skills for web and motion (found by search, unchecked)
- https://github.com/freshtechbro/claudedesignskills (27 plugins: Three.js, GSAP, React Three Fiber, Framer Motion).
- GSAP's official skills for Claude Code (timelines, easing) and Impeccable (design polish, already in section 1).
- https://github.com/HermeticOrmus/LibreUIUX-Claude-Code (152 agents, 74 skills: big, costs many tokens per chat).
- Directory: https://vibehackers.io/claude-code/category/frontend-design (star counts looked wrong).
- Rule: install one at a time, copy only the skill folder, read it first.

## About the video
Sponsored by SerpApi. Site Clone, Animate and Blender to Web share one author, who likely made the video, and the description links to a paid course. Treat the picks as suggestions, not proof.

## Adding more
Add a line under the right heading: name, link, one or two sentences. New category? Add a heading.
