# Graph Report - apps/extension  (2026-10-11)

## Corpus Check
- Corpus is ~14,881 words - fits in a single context window. You may not need a graph.

## Summary
- 141 nodes · 264 edges · 11 communities
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Extension Code 0|Extension Code 0]]
- [[_COMMUNITY_Extension Code 1|Extension Code 1]]
- [[_COMMUNITY_Extension Code 2|Extension Code 2]]
- [[_COMMUNITY_Extension Code 3|Extension Code 3]]
- [[_COMMUNITY_Extension Code 4|Extension Code 4]]
- [[_COMMUNITY_Extension Code 5|Extension Code 5]]
- [[_COMMUNITY_Extension Code 6|Extension Code 6]]
- [[_COMMUNITY_Extension Code 7|Extension Code 7]]
- [[_COMMUNITY_Extension Code 8|Extension Code 8]]
- [[_COMMUNITY_Extension Code 9|Extension Code 9]]

## God Nodes (most connected - your core abstractions)
1. `scanRoot()` - 13 edges
2. `extractJobPageMeta()` - 12 edges
3. `fillFormFields()` - 9 edges
4. `detectCustomYesNoToggles()` - 8 edges
5. `isOurWidget()` - 7 edges
6. `textOf()` - 7 edges
7. `sanitizeFieldLabel()` - 6 edges
8. `querySelectorAllDeep()` - 6 edges
9. `detectFormFields()` - 6 edges
10. `fillLocationTypeahead()` - 6 edges

## Surprising Connections (you probably didn't know these)
- `apiRequest()` --calls--> `getSettings()`  [EXTRACTED]
  src/shared/api-client.ts → src/shared/settings.ts

## Communities (11 total, 0 thin omitted)

### Community 0 - "Extension Code 0"
Cohesion: 0.08
Nodes (17): AssistFillScope, filterFieldsByFillScope(), ApplyAiSuggestion, ApplyFieldAnswer, AssistSessionView, ExtensionMessage, ExtensionResponse, JobPageMeta (+9 more)

### Community 1 - "Extension Code 1"
Cohesion: 0.10
Nodes (19): dependencies, react, react-dom, devDependencies, @types/chrome, @types/react, @types/react-dom, typescript (+11 more)

### Community 2 - "Extension Code 2"
Cohesion: 0.26
Nodes (14): installHostClickShield(), detectSite(), extractGeneric(), extractGreenhouse(), extractIndeed(), extractJobPageMeta(), extractLever(), extractLinkedIn() (+6 more)

### Community 3 - "Extension Code 3"
Cohesion: 0.18
Nodes (14): APPLY_CONTAINER_SELECTOR, APPLY_OVERLAY_SELECTOR, elementIsDisplayed(), EmptyFieldAudit, FIELD_SELECTOR, FillResult, findTypeaheadOptions(), inApplySurface() (+6 more)

### Community 4 - "Extension Code 4"
Cohesion: 0.24
Nodes (13): applicationQuestionLabel(), cleanLabelText(), cssPath(), detectCustomYesNoToggles(), isCountryCodeControl(), isPronounField(), isUseNameOnlyCheckbox(), labelFor() (+5 more)

### Community 5 - "Extension Code 5"
Cohesion: 0.32
Nodes (7): App(), apiRequest(), ExtensionApiError, DEFAULT_SETTINGS, getSettings(), saveSettings(), ExtensionSettings

### Community 6 - "Extension Code 6"
Cohesion: 0.24
Nodes (10): auditEmptyRequiredFields(), collectOpenShadowRoots(), fillCheckbox(), fillFormFields(), fillRadioGroup(), findYesNoPair(), isFieldEmptyOnPage(), isLocationField() (+2 more)

### Community 7 - "Extension Code 7"
Cohesion: 0.25
Nodes (7): compilerOptions, jsx, paths, strict, extends, include, @/*

### Community 8 - "Extension Code 8"
Cohesion: 0.53
Nodes (6): fillLocationTypeahead(), fillTextControl(), nextFrame(), setNativeValue(), sleep(), waitForTypeaheadMatch()

### Community 9 - "Extension Code 9"
Cohesion: 0.40
Nodes (5): collectRoots(), dedupePhoneFields(), detectFormFields(), detectFormFieldsWithRetry(), hasOpenApplySurface()

## Knowledge Gaps
- **32 isolated node(s):** `name`, `version`, `private`, `type`, `dev` (+27 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `extractJobPageMeta()` connect `Extension Code 2` to `Extension Code 0`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Why does `fillFormFields()` connect `Extension Code 6` to `Extension Code 8`, `Extension Code 0`, `Extension Code 3`?**
  _High betweenness centrality (0.011) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _32 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Extension Code 0` be split into smaller, more focused modules?**
  _Cohesion score 0.07862903225806452 - nodes in this community are weakly interconnected._
- **Should `Extension Code 1` be split into smaller, more focused modules?**
  _Cohesion score 0.1 - nodes in this community are weakly interconnected._

Scope note: structural code extraction only. Documents and images were not semantically extracted.
