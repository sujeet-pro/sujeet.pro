# sujeet.pro

Source for [sujeet.pro](https://sujeet.pro), the personal site of Sujeet Jaiswal. Every post is a plain Markdown file you can read right here on GitHub.

## Sections

| Folder | Section |
| :--- | :--- |
| [engineering/](engineering/) | Engineering: tradeoffs, architecture notes, technical deep dives |
| [leadership/](leadership/README.md) | Leadership (coming soon) |
| [life/](life/README.md) | Life (coming soon) |
| [fiction/](fiction/README.md) | Fiction (coming soon) |
| [tom/](tom/README.md) | Top of My Mind (coming soon) |

Raw notes and early thinking live at [notes.sujeet.pro](https://notes.sujeet.pro).

## Toolchain

[`mise.toml`](mise.toml) pins **Node 26.15.1** and **npm 12.2.3** for local development and CI. With [mise](https://mise.jdx.dev/) installed, run:

```text
mise install
mise exec -- node --version
mise exec -- npm --version
```

Activate mise in your shell for automatic version switching, or prefix commands with `mise exec --`. Both npm projects enforce these exact versions through `engines` and `engine-strict`.

Cloudflare Pages uses `_site/.node-version` because it does not read `mise.toml`. Its build command must also install the npm version from `_site/package.json`; see [the site guideline](.agents/guidelines/site.md).

## How it works

- **Content** sits in the section folders. Each post is `<section>/…/<post>/index.md`, plain GitHub Flavored Markdown with YAML frontmatter. Its images, audio and PDF are in `_assets/` next to it. Figures ship in desktop and mobile, dark and light variants. A group folder whose `README.md` sets `series: true` is a series.
- **The site** is an [Astro](https://astro.build) app in [`_site/`](_site/). It renders the section folders and deploys to Cloudflare Pages.
- **The content pipeline** in [`.agents/pipeline/`](.agents/pipeline/README.md) runs locally. It plans and renders figures, covers and social images, voices an audio edition, builds a PDF and an llms file, then links them into the post's frontmatter. For published posts it also writes copies for Hashnode, Dev.to and Medium.

```text
cd _site && npm ci && npx astro dev      # site
node .agents/pipeline/cli.mjs status     # pipeline
```

## Writing a post with an agent

Ask for "a PR for a post about …" (Antigravity or OpenCode). The section decides the kind: Engineering posts are researched and fact-checked, Life posts start from an interview or notes. The skills in [`.agents/skills/`](.agents/skills/) take it to a pull request and prepare the cross-posts; renders that need the Mac are listed in the PR. Stages and artifacts: [workflow.md](.agents/guidelines/workflow.md).

Agent and authoring rules: [AGENTS.md](AGENTS.md), [.agents/guidelines/](.agents/guidelines/README.md) and [.agents/rules/](.agents/rules/).
