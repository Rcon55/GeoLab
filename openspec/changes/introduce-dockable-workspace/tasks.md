## 1. Planning
- [x] 1.1 Record approved scope, source boundaries and dependency on shell PR #20.
- [x] 1.2 Verify Dockview dependency, license and lockfile.
## 2. Implementation
- [ ] 2.1 Add panel registry and Dockview shell with independent instances, close and placement controls.
- [ ] 2.2 Add local workspace route and preserve source/navigation behavior.
- [ ] 2.3 Integrate structured database curves and scoped scalar panels.
- [ ] 2.4 Verify theme, chart resizing, drag/tab/split and source disposal.
## 3. Verification
- [ ] 3.1 Run strict OpenSpec, frontend build and regression/browser tests.
- [ ] 3.2 Capture desktop screenshots and verify visual behavior.
- [ ] 3.3 Record limitations, rollback and maintainer acceptance before archive.

Dockview React 8.11.1 installed successfully, MIT license and React 19 peer support verified from npm-generated lockfile. Initial frontend build and 22 unit tests passed, strict OpenSpec passed; initial new browser test exposed nonnumeric initial axes, corrected in follow-up. Locked CI and visual verification pending.
