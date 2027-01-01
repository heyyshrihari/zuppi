# Maintaining the project

## Publish it for the first time

1. Create a public repository on GitHub, without adding any files there, and push this one.
2. **Protect `main`.** Settings → Rules → Rulesets → New ruleset → Import a ruleset → choose `.github/rulesets/protect-main.json` → Create.
3. **Say who approves.** Create `.github/CODEOWNERS` with one line, using your GitHub name: `* @your-name`
4. Settings → Actions → General: require approval for workflows from **all external contributors**, and give workflows read-only permission.
5. Settings → Security: turn on private vulnerability reporting, which `SECURITY.md` relies on.
6. Create the label `experience` for the feedback form.

After the checks have run once, edit the ruleset and add "Require status checks to pass" with **Types, style and tests** and the three **Desktop app on …** checks.

## What the protection does

- Nobody can push to `main` directly, delete it or rewrite its history.
- Every change needs a pull request that the code owner approved. New commits after an approval need a new one.
- People without write access can never merge, whatever the settings are. Give write access only to people you trust.
- GitHub does not let anyone approve their own pull request. Administrators can therefore merge their own pull requests without an approval, but still cannot push directly.

Test it once with a second account or a friend: open a pull request and check that it cannot be merged.

## Release a version

1. Set `homepage` in `packages/core/branding.json` to the address of the repository or website. Linux needs it for the `.deb` package.
2. Raise `version` in `apps/desktop/package.json`, and work through the [release checklist](RELEASE_CHECKLIST.md).
3. Push a tag such as `v0.2.0`. The workflow **Release** builds on real Mac, Windows and Linux machines and creates a **draft**.
4. Download each installer from the draft, try it, then publish the draft.

| System              | File                                      | Notes                                                 |
| ------------------- | ----------------------------------------- | ----------------------------------------------------- |
| macOS 13 or newer   | `Zuppi-mac.dmg`                           | Apple and Intel chips in one app                      |
| Windows 10 or newer | `Zuppi-win.exe`                           | Installs with one click, without administrator rights |
| Linux               | `Zuppi-linux.AppImage`, `Zuppi-linux.deb` | The AppImage runs without installation                |

### Signing

Without a signature, systems warn about the app or refuse it. Most people stop there, so sign before inviting the public.

- **macOS:** the Apple Developer Program costs 99 US dollars a year; there is no free way. Store the certificate and the Apple ID as the secrets that `.github/workflows/release.yml` names. macOS refuses downloaded apps without it.
- **Windows:** [SignPath Foundation](https://signpath.org) signs open-source projects for free, after an application. [Azure Artifact Signing](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) costs about 10 US dollars a month. Even signed apps show a SmartScreen warning until enough people have installed them.
- **Linux:** not needed. The release contains `SHA256SUMS.txt`.

## Download button on the website

- Link to `https://github.com/OWNER/REPOSITORY/releases/latest/download/FILE`. It [always leads to the newest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases), because the file names carry no version.
- Detect the system with `navigator.userAgentData?.platform`, and `navigator.userAgent` where that is missing (Safari and Firefox). Show one button, such as "Download for Windows".
- Always show links to the other systems below it. Detection can be wrong, and people download for other computers.
- Start the download on the click, never by itself when the page opens.
- Do not try to tell Intel and Apple chips apart: [Safari does not reveal it](https://projects.blender.org/infrastructure/blender-org/issues/93614). That is why there is one file for both.
- On phones, say that the app is for computers, and offer the web version.

## Feedback and testimonials

Praise from users on a website is called a **testimonial**; a page full of them is often called a **wall of love**.

1. People use the form "Share your experience". It asks whether and under which name they may be quoted.
2. Quote only people who chose "Yes". Use the name they chose, and link to the issue, so that everyone can see that it is real.
3. Shorten if needed, but never change the meaning. Never invent a quote or pay for one.
4. Remove a quote when its author asks.
5. Answer criticism as well. It is worth more than praise.

The app itself collects nothing, and it should stay that way: no ratings pop-ups and no usage statistics.
