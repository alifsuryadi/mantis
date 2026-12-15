# Third-party licenses

Telisik itself is licensed under the GNU Affero General Public License v3.0
(see [LICENSE](LICENSE)). It includes or links the components below, each under
its own license.

| Component | Used for | License | Copyright | License text |
|---|---|---|---|---|
| [Nalar](https://github.com/alifsuryadi/nalar) v0.5.0, based on [Norma](https://github.com/Autumn-27/Norma) (and the [BaaRai fork](https://github.com/BaaRai/Norma)) | Agent harness SDK (Go module `github.com/alifsuryadi/nalar`) | Apache License 2.0 | Copyright 2026 Autumn-27; modifications by PT Visionet Data Internasional | [third_party/nalar/LICENSE](third_party/nalar/LICENSE), notice in [third_party/nalar/NOTICE](third_party/nalar/NOTICE) |
| acp-kernel (ported into Nalar's `noa` package) | Context compression rules | MIT | Copyright (c) 2026 ranxianglei | Noted in Nalar's source and [third_party/nalar/NOTICE](third_party/nalar/NOTICE) |
| Web console template | Starting point of `web/` | MIT | Copyright (c) 2024 Mohammed Arham Khan | [web/LICENSE](web/LICENSE) |
| [DM Sans](https://github.com/googlefonts/dm-fonts) via `@fontsource-variable/dm-sans` | Web console body text | SIL Open Font License 1.1 | Copyright 2014 The DM Sans Project Authors | [third_party/fonts/dm-sans/LICENSE](third_party/fonts/dm-sans/LICENSE) |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif) via `@fontsource-variable/source-serif-4` | Web console titles and wordmark | SIL Open Font License 1.1 | See the license text | [third_party/fonts/source-serif-4/LICENSE](third_party/fonts/source-serif-4/LICENSE) |
| Knowledge pack data (MITRE ATT&CK, OWASP WSTG, CWE) | `knowledge/data/` | Each source's own terms | See the notice | [knowledge/NOTICE](knowledge/NOTICE), [knowledge/licenses/](knowledge/licenses/) |

## Other Go and npm dependencies

The remaining Go modules are listed in [go.mod](go.mod) and the npm packages in
[web/package.json](web/package.json) / [web/package-lock.json](web/package-lock.json).
Each keeps its own license. To produce a full report:

```bash
go install github.com/google/go-licenses@latest
go-licenses report ./... > go-licenses.csv
```

```bash
cd web && npx license-checker --production --summary
```
