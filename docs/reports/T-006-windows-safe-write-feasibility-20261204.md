# T-006 Windows safe-write API feasibility

Status: **API feasibility demonstrated on one non-elevated Windows/NTFS environment; not product acceptance.** No persistence implementation, native addon build or release gate was approved by this probe.

## Purpose and boundary

The independent design review left the standard-user Windows namespace barrier and directory-relative no-replace primitive unresolved. An evidence-only C# program invoked the real Windows APIs in fresh, owned directories under `C:/Users/bagma/AppData/Local/Temp/opencode`. No filesystem effects were mocked, no compiler/toolchain was installed and no execution policy was changed. The probe uses the system C# compiler through `Add-Type`; it does not compile or load the extension's C++ addon.

Raw scripts, prior versions, syscall results, failed-attempt records and fixture directories are retained under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/windows-namespace-probe/` and the recorded approved temporary roots. No successful channel, published artifact or user repository was changed.

The independent review's original report is also retained there as `design-review-original.md`, SHA-256 `5b5be5a1427efe8d9997649af5bcde33f4d299eae657917effd03a654d7aabb7`, before formatting-only normalization of the repository report. Its BLOCK verdict and reviewed source/spec hashes are unchanged.

## Observations

`result-07.json` records a 64-bit process, NTFS and `effectiveAdministrator: false`:

| Real operation                                                                                                                    | Observed result                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source open through `NtCreateFile`, relative to a held parent directory                                                           | Succeeded with explicit file rights including `SYNCHRONIZE`, `FILE_OPEN_REPARSE_POINT` and synchronous non-alert I/O.                                                                                                                                                                  |
| `NtSetInformationFile(FileRenameInformation)` to an existing leaf, target relative to a held directory, `ReplaceIfExists = FALSE` | `STATUS_OBJECT_NAME_COLLISION` (`C0000035`, DOS 183); both exact original and candidate bytes remained unchanged.                                                                                                                                                                      |
| Preserve original into a vacant retained name, then publish into the vacant active name                                           | Both succeeded; exact original bytes remained at the retained name and exact candidate bytes appeared at the active name.                                                                                                                                                              |
| Flush moved/published file handles                                                                                                | Succeeded.                                                                                                                                                                                                                                                                             |
| Flush directory handle opened with generic write, generic read/write, or explicit directory write rights                          | Succeeded. Read-attributes-only handle failed with access denied (5), as retained in the same result.                                                                                                                                                                                  |
| Write through an independently open descriptor after preservation and candidate publication                                       | Late exact bytes remained in the retained original inode; the separately published candidate stayed unchanged. This disproves any universal claim that moving a file stops old-descriptor writers, while demonstrating retention rather than erasure.                                  |
| Move the held original-parent pathname away and put another directory at its former pathname                                      | Source/target-relative mutation touched the moved original parent only; exact replacement-directory bytes remained unchanged. Flushing the retained parent succeeded. This is capability confinement, not proof that a product save should acknowledge after logical-root replacement. |

These are individual observed API outcomes, not proof of hardware persistence after power loss. The final probe still requires production attribute/type/identity checks, bounded reads, authority validation, crash journaling and careful publication verification. No symlink/reparse rejection, non-NTFS filesystem, alternate Windows version/architecture, source-substitution race, C++ Node-API binding, official editor runtime or packaged install was validated here.

## Failed evidence retained

- Attempt 1: the harness presumed the preserve destination existed and threw on the read. Original `NamespaceProbeV1.cs`, the untouched fixture and `first-run-failure.json` remain. Its empty `result.json` is not a test result.
- Attempt 2 (`result-02.json`): Win32 `SetFileInformationByHandle(FileRenameInfo)` with a relative target/root handle returned invalid parameter (87) for all attempted moves. The directory-flush observations were still recorded; this call sequence is not the selected product primitive.
- Attempt 3 (`result-03.json`): the native `NtSetInformationFile` target-relative sequence succeeded, but its source was opened by absolute path. It did not establish source-relative or parent-replacement behavior.
- Attempts 4 and 5: relative `NtCreateFile` returned `C000000D`/87 while the probe requested generic rights without explicit `SYNCHRONIZE`; removing `OBJ_DONT_REPARSE` alone did not fix it. Source snapshots and failure records remain. This does not independently settle whether that object-attribute flag is supported.
- Attempt 6: explicit native rights progressed, then `.NET File.ReadAllText` failed because its restrictive sharing conflicted with the deliberately open write descriptor. Its source and failure record remain. Attempt 7 changed that evidence read to explicit read/write/delete sharing, not the product assertion.

No incomplete attempt is counted as a native backend pass. No timeout, test assertion, process-interruption invariant, coverage threshold or safety gate was relaxed.

## Provenance and reproduction

| Raw file                                 | SHA-256                                                            |
| ---------------------------------------- | ------------------------------------------------------------------ |
| `NamespaceProbe.cs` (complete attempt 7) | `09b0fc73eced6d122e7b56053cee686ccfe2929428ce3d4ed71fd73b8c0f9858` |
| `result-07.json`                         | `8179e4fabb06c4f6b6e94622166b84ba02501917ca9fcf059146a5174d6f4897` |
| `NamespaceProbeV2.cs` / attempt 2        | `06ad87e48e9d275c663d6b6eb5e1a18e48d9e8e68549fedcd8b2dfd80d86a7b7` |
| `result-02.json`                         | `25525ba282cd04195fa745eda426a90d1431a5f7a3af60fb84dfec5794e49ab4` |
| `NamespaceProbeV3.cs` / attempt 3        | `82c74ce7000d7bcb2e0deee1dbd32dd961bd870c9e548b5fa210ae9188d1a711` |
| `result-03.json`                         | `cc639245940608df35f7526cdd27f329165d02cb22fdbb30108327fb4829a3a2` |

Run once in a fresh PowerShell process (each call deliberately creates and retains a fresh owned fixture):

```powershell
$ErrorActionPreference = 'Stop'
$directory = 'C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/windows-namespace-probe'
Add-Type -TypeDefinition (Get-Content -LiteralPath "$directory/NamespaceProbe.cs" -Raw) -Language CSharp
[StoreNamespaceDurabilityProbe]::Run('C:/Users/bagma/AppData/Local/Temp/opencode') | ConvertTo-Json -Depth 12
```

## Primary API references

Consulted December 4, 2026; observations above come from the raw probe, not documentation alone:

- [Microsoft `NtSetInformationFile`](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntsetinformationfile): user-mode naming, information class 10 and source DELETE access.
- [Microsoft `FILE_RENAME_INFORMATION`](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information): relative target `RootDirectory`, false replacement flag, same-volume operation and buffer size.
- [Microsoft `FlushFileBuffers`](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers): required write access and the distinction from privileged volume-wide flushing. Successful directory calls here do not expand the documented hardware guarantees.

## Remaining gate

Implement and independently test the actual native capability and full journaled persistence routing. Preserve the strict synchronized active/recovery race assertions and both original process-crash expectations. The focused release remains **No-go** until the implementation, full six-cell matrix and required real-product evidence pass.
