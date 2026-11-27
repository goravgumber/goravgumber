# Profile README setup

1. Create or open the public repository named `goravgumber`.
2. Put `README.md` at the repository root.
3. Put `activity-graph.yml` at `.github/workflows/activity-graph.yml` and `generate-activity-graph.mjs` at `.github/scripts/generate-activity-graph.mjs`.
4. In the repository, open **Settings → Actions → General → Workflow permissions** and allow read and write permissions if the workflow cannot publish the `output` branch.
5. Open **Actions → Generate contribution activity graph → Run workflow** once (or push to `main`).
6. After the workflow succeeds, refresh your GitHub profile.

## Notes

- The Recent contribution activity graph is generated directly by GitHub Actions and published to the `output` branch, so it does not depend on third-party Vercel deployments.
- The GitHub Stats and Most Used Languages cards use `github-readme-stats.vercel.app`.
- The language card measures code proportions in public repositories; it is not a measure of proficiency and does not include contributions to other people's repositories.
- GitHub's native contribution graph remains the source of truth for the contribution calendar.
- GitHub counts contributions according to its own criteria. Commits must use an email associated with your GitHub account, among other conditions.
