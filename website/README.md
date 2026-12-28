# Marketing website

Plain HTML and one stylesheet, from the approved "Option A" design. There is no build step, no JavaScript, and nothing
loads from another site. It is separate from the two apps: its own Netlify site, no Supabase settings, no app version.

| File | What |
|---|---|
| `index.html` | Home page, with the free ebook form |
| `book.html` | Book a call: a form until a booking calendar is chosen |
| `thanks-ebook.html`, `thanks-call.html` | Where each form lands after it is sent |
| `privacy.html` | What the forms collect (draft wording) |

- **See it on a computer:** `python3 -m http.server 8790 -d website`, then open http://localhost:8790. The forms only work on Netlify.
- **Test it:** `node tests/browser/website-e2e.mjs`

## Netlify

1. **Team settings > General > Visitor access > Default project visibility:** choose "Private for new projects", so only the team owner can open the new site. Sites that already exist don't change.
2. **Add new project > Import a Git repository >** GitHub > this repository. **Base directory:** `website`. No environment variables.
3. **Forms > Enable form detection**, then **Deploys > Trigger deploy**: Netlify finds the forms on the next deploy.
4. **Forms > Submission notifications:** add an email notification, so a new request reaches an inbox.

A change to `website/` on `main` deploys on its own.

## Before it goes public

- Replace "Your Business Name" on every page, and check the year in the footer
- Add Garrett's photo (`index.html` has the line to swap in)
- Approve the wording, including the privacy page
- Decide how the ebook is delivered: today the form only collects the request
- Remove the `X-Robots-Tag` line in `netlify.toml`, so search engines can list the site
- Make the project public in Netlify, connect the web address, and send both forms once as a visitor
