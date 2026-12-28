# Publishing a source release

AzWeave is distributed through GitHub. `package.json` is private to prevent accidental npm publication. A push to `main` updates the source; a version tag and GitHub Release are separate steps.

## Before tagging

**Required for the next preview.** Rehearse the [guided Orders workshop](WORKSHOP.md#guided-orders-workshop) with a live presenter. Record the build, fixture, elapsed time, completion of each task and any manual link repairs or trips outside Studio. Keep customer material out of the repository. Record automated walkthrough results separately.

1. Review the changes since the last release. Update `CHANGELOG.md`, user guidance, tool contracts and third-party notices. Set the target version in `package.json` and `package-lock.json` with `npm version APPROVED_VERSION --no-git-tag-version` if needed. Replace the placeholder with the approved version.
2. Run `git status --short`, `git diff --check` and `git ls-files`. Inspect the contents of each file. Exclude libraries, exports, generated assets, local MCP settings, tokens and personal paths. Use only synthetic examples in screenshots.
3. Check icon sources and [terms](../THIRD_PARTY_NOTICES.md). If an archive has changed, review its origin, extracted SVGs, identifiers and terms before updating the hash in `scripts/icons.mjs`. Run `npm run check:guidance` and investigate failures.
4. Merge the reviewed pull request after all checks pass. Confirm the GitHub Actions run on `main` passes. Clone into a new temporary directory to verify that no ignored files are required:

```sh
git clone https://github.com/ffa2-personal/AzWeave.git release-check
cd release-check
git rev-parse HEAD
npm ci
npm run build
npm test
npm run test:browser
npm run test:parity
```

Use an isolated library to try [the workshop](WORKSHOP.md), open a presentation offline and verify a read-only MCP session. Confirm the version, commit SHA and release notes.

## Publish after review

From the verified clean checkout, confirm `package.json` contains the approved version. Use a POSIX shell or Git Bash and verify the tag does not exist before running the commands.

```sh
version=$(node -p "require('./package.json').version")
git tag -a "v$version" -m "AzWeave $version"
git push origin "v$version"
gh release create "v$version" --verify-tag --draft --title "AzWeave $version" --notes-file CHANGELOG.md
```

Edit the draft to include only the relevant release notes, setup link, supported Node versions, first-build network requirements and known limitations. Use GitHub's source archives. Do not upload the working directory or generated icon catalogs. Review the draft, then publish it in GitHub Releases.

For the Windows installer, follow [Release the Windows installer](RELEASING_WINDOWS.md).

Verify the public release page, tag SHA and ZIP installation. If a defect surfaces, document it, fix it on `main` and publish a patch version. Never move a published tag to a different commit.
