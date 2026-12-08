# Location Architecture

This document defines the boundary between physical geography in `LocationModule` and editorial audiences in
`CommunityModule`, together with the current domain model for Countries, Localities, Communities, physical event Venues,
and future geographic matching.

## Module Boundary

`LocationModule` owns physical geographic reference data. It serves the supported ISO country catalog and owns Locality
and Venue persistence and lookup. It does not own Community persistence, Gig moderation, feed delivery, Telegram
workflows, or calendar integration.

`CommunityModule` owns Community persistence, public catalog reads, and lookup by ID or route. It depends on
`LocationModule` through `CountryService` to verify supported countries and through `LocalityService` to validate
Community geography references.

Current persistence:

- `Locality`
- `Venue`

Current editorial-audience persistence:

- `Community`, owned by `CommunityModule`

The two independent relationship axes are:

```text
ISO country code → Locality → Venue
Gig / GigCandidate → Community[]
```

`Locality` is a named geographic context used to locate a Venue. It is not necessarily a city: it may represent a town,
municipality, broader administrative area, or another useful geographic context for an event.

`Venue` is a concrete reusable physical event location, such as a club, concert hall, festival ground, or temporary
festival site.

`Community` is an event audience and feed assignment. It is independent from the physical location hierarchy, so one Gig
may be assigned to multiple Communities regardless of where its Venues are located.

`Region` is not an entity in the project. Administrative context needed to distinguish equal Locality names belongs in
`Locality.qualifier`; the project does not maintain a separate Region catalog or relationship.

Every collection has its own repository boundary. One feature service may depend on another feature's application
service, but a repository must not query a model owned by another feature. Locality creation verifies `countryIso`
through `CountryService` before `LocalityRepository` persists it.

`LocationModule` owns the static Country catalog together with Locality and Venue persistence and application behavior.
`AdminModule` owns the authenticated administrative HTTP controllers and their versioned Locality and Venue request and
response contracts.

Public and admin GigCandidate creation, moderation, approval, Gig persistence, public Gig feed responses, Telegram text,
and calendar creation use the Locality and Venue catalogs. Gigs persist `venueIds`; incomplete GigCandidates may
temporarily persist `localityId` until moderation assigns one or more Venues. Gig and GigCandidate persistence and
resource contracts no longer depend on the legacy `country`, `city`, or `venue` fields.

## Country

Country is reference data rather than a Mongo entity. `CountryService` owns the versioned in-code snapshot of supported
uppercase ISO 3166-1 alpha-2 codes and exposes both the complete public catalog and membership validation. The snapshot
is sourced from the English UNSD M49 table and is updated explicitly in code so ordinary requests never depend on
external network or HTML availability.

`GET /v1/countries` returns every supported ISO code. Clients localize country names with `Intl.DisplayNames`;
country-name translations are not stored. The application has no Country collection, ObjectId, repository,
configured-country state, or Country administration API. A legacy physical collection may remain temporarily after a
deployment, but it is not an application data source and is removed through the deployment cleanup procedure.

Locality and Community store `countryIso` directly and validate it through `CountryService`. HTTP DTOs still normalize
and validate external ISO syntax, while application services enforce membership in the supported catalog.

## Locality

`Locality` represents a named geographic context used to locate a Venue. It is not required to be a city: a town,
settlement, municipality, broader administrative area, or another useful geographic context is valid. The current model
contains:

- an opaque stable `id`
- `countryIso`, which must be a supported ISO 3166-1 alpha-2 code
- a required canonical `name`
- an optional canonical `qualifier` for disambiguating equal names
- required searchable `aliases`, which may be empty
- a required IANA `timeZone`

Locality has no `isActive` state. Geographic names and qualifiers remain canonical stored data; aliases may initially
cover alternative-language spellings without introducing a translation dependency.

The tuple `countryIso + name + qualifier` is unique using case-insensitive collation. Admin catalog reads may filter by
`countryIso` and search canonical names, qualifiers, and aliases. The `countryIso` relationship is immutable in the
current update contract.

Locality deletion is currently disabled with `501 Not Implemented` while Venue and Community reference handling and
atomic coverage cleanup are being designed.

## Venue

`Venue` is a reusable catalog entity representing a concrete physical event location. It is the single model for clubs,
concert halls, festival grounds, and temporary festival locations; the project does not maintain a separate embedded
physical-location value object.

The current Venue model contains:

- an opaque stable `id`
- `localityId`, which references a Locality
- a required canonical `name`
- required searchable `aliases`, which may be empty
- `isActive`, which controls whether the Venue may be assigned to new events

Country and time zone come from Locality. They are not duplicated on Venue. A temporary or closed Venue remains
available to historical Gigs but is excluded from new assignments after deactivation.

Address and coordinates are intentionally excluded until a consumer and a reliable data-entry or geocoding boundary
exist. Multiple stages inside one festival site remain one Venue. Independently addressable venues used by the same
festival are separate Venues.

The pair `localityId + name` is unique using case-insensitive collation because the current model has no address or
coordinates with which to distinguish exact name collisions inside one Locality. When a real collision exists, the
canonical names must include a stable qualifier such as a district or branch. Aliases support variants such as
`Razzmatazz` and `Sala Razzmatazz` without creating duplicate Venues. Search comparison removes Unicode diacritics, so
mechanical variants such as `Olímpic` and `Olimpic` do not need to be stored as aliases.

## Community

A Community represents an event audience and feed, not a municipal boundary and not the physical venue of an event. For
example, the Barcelona Community may contain an event in Badalona or a festival outside Barcelona.

The current Community model contains:

- an opaque stable `id` used by application and persistence relationships
- `countryIso`, stored as an uppercase ISO 3166-1 alpha-2 code
- `slug`, used as the human-readable route segment within a country
- `nameTranslationKey`, used with the fixed `community` namespace to get the localized Community name
- `timeZone`, stored as an IANA time-zone identifier for Community-level scheduling
- `isActive`, which controls new assignments and public catalog visibility
- a required `defaultLocalityId`, which references the starting Locality for suggestion-form defaults
- required `coverageLocalityIds`, a non-empty list of distinct Locality references that includes the default Locality

Community does not also store a canonical `name`. Its label is translatable UI content, while Locality and Venue names
are canonical catalog data.

The pair `countryIso + slug` is unique. The opaque `id`, rather than the slug, is stored on Gigs and GigCandidates so a
route slug can change without rewriting all relationships.

Geography references are stored as MongoDB ObjectIds and mapped to string IDs at the repository boundary. Creation and
updates verify every covered Locality through `LocalityService`. Multiple Communities may share the same default
Locality, and their coverage may overlap. Coverage may span countries; `countryIso` identifies the audience route and
does not restrict physical event locations. Community time zone remains an independent setting.

The model has no default Community or custom sort position. The existing Barcelona entry route remains an explicit
application decision until the product introduces a Community chooser or another root-route policy.

## Community Routes and Catalog

The canonical feed route keeps its existing shape:

```text
/feed/:country/:communitySlug
```

For example, `/feed/es/barcelona` addresses the Barcelona Community. The `barcelona` segment describes an audience and
does not assert that every event is physically inside Barcelona. Feed queries map `countryIso + communitySlug` to a
Community `id` and use that ID for stored relationships.

The public active Community catalog is exposed as:

```text
GET /v2/communities
```

The response exposes `nameTranslationNamespace: "community"` once at the catalog level and contains a `communities`
array. The endpoint returns active Communities only, so `isActive` is intentionally omitted from the wire contract. Each
Community includes `defaultLocality` (`id`, `countryIso`, `name`, optional `qualifier`, `timeZone`) and
`coverageLocalityIds`. `CommunityService` loads distinct default Localities in one batch through `LocalityService`, and
the HTTP mapper exposes only the public Locality fields. The catalog does not use Mongoose population.

The catalog endpoint exposes V2 only, and the frontend catalog client uses V2. The separate detail endpoint is
`GET /v1/communities/:country/:communitySlug`; it returns geography and `isActive`, including for inactive Communities,
and returns `404` when the Community does not exist. No frontend code currently calls it: the frontend's
`getCommunityByRoute` helper searches the active catalog instead. Community-specific `/suggest/:country/:communitySlug`
pages are not implemented.

### Public Suggestion Form

The current entry point is `/suggest`. The server loads Countries, translated Community options, and form text. The
Locality catalog loads on the client for the selected Country. The Venue catalog loads for the selected Locality only
when additional details are expanded.

The user chooses one Community, or the form selects it automatically when only one active Community is available. Its
default Locality and that Locality's Country initialize the form and any new suggestion after a successful submission.
The Country comes from the default Locality, independently of the Community's route country. On a Community change,
automatic defaults follow the selected Community only while Country, Locality, and Venue values remain unchanged. React
Hook Form `dirtyFields` tracks value changes rather than clicks or focus; editing other fields does not block automatic
location defaults. Automatic updates also replace the comparison baseline. Returning location values to that last
automatic baseline allows the next Community change to update them again.

Localities covered by the selected Community appear before all other Localities, with each group sorted alphabetically.
Search preserves this priority, and the default Locality has no separate sorting priority. Country remains a catalog
filter, and Localities outside Community coverage are allowed. Community selection currently does not change the URL.

### Administrative Gig Forms

Administrative candidate and Gig forms allow multiple Community assignments. Their Locality options prioritize the
combined coverage of all selected Communities, using the same alphabetical ordering within each group as the public
form. Coverage is a display priority, not a restriction on event locations.

When creating a candidate, the only available Community is selected automatically. Otherwise, the administrator chooses
Communities explicitly. The first selected Community supplies the default Locality and its Country; adding another
Community only expands coverage priority. Changing the first Community follows the same location-value and baseline
rules as the [public form](#public-suggestion-form).

When editing a candidate or Gig, the form restores saved values only. An empty candidate location remains empty, and
changing Community assignments never substitutes a default or clears Country, Locality, or Venue values. Only the
coverage ordering changes; location fields remain individually editable.

### AI Lookup Location Matching

`POST /v1/admin/gig-candidates/lookup` returns `{ gigDraft: null }` when AI finds no gig. When a gig is found, the
response contains `gigDraft`, the original `locationHint` (`locality`, `country`, `venue`), and a required
`locationMatch`. The application service performs catalog matching after either the real AI provider or the development
stub returns names; neither AI implementation selects database IDs.

`locationMatch` is `null` unless exactly one Locality matches the hinted Country and Locality name or alias. Otherwise,
it contains `countryIso` and `localityId`, plus `venueId` only when exactly one active Venue in that Locality matches
the hinted Venue name or alias. Matching uses the shared geographic search normalization, including case, diacritics,
punctuation, and whitespace. Ambiguous names never select the first record. Catalog failures propagate as failures
instead of being reported as missing matches.

The form applies the returned IDs without matching names against its cached catalog. A Locality-only match clears any
previous Venue selection and keeps the hint for manual selection. A full match hides the hint. An unmatched location
keeps existing location values and shows the hint. Lookup does not persist candidate state; normal save validation still
checks all references and Venue membership in the selected Locality.

## Community Administration

`/admin/communities` manages the current Community fields through create and edit dialogs. Names are selected from
existing `community` translation records in the default language maintained in Text content. Activating a Community
requires a non-empty, active, plain-text name; an inactive Community may be saved before its translation is ready.

The authenticated admin API exposes:

- `GET /v1/admin/communities` — all Communities, including inactive entries
- `GET /v1/admin/communities/:id` — one Community
- `POST /v1/admin/communities` — create a Community (`201`)
- `PATCH /v1/admin/communities/:id` — change country, slug, name translation key, time zone, active state, or geography

Create requests require `defaultLocalityId` and `coverageLocalityIds`; patch requests may update either field while
preserving the combined geography constraints. Both are returned in admin responses. The existing create/edit dialog
selects a default Locality and multiple coverage Localities. Selecting a default adds it to coverage, where it cannot be
removed until another default is selected. If no Locality exists, one must be created in Locations first.

Duplicate country/slug pairs return `409`. Deactivation removes Communities from the public catalog and prevents new
assignments while retaining historical references. Active Community creation and Community updates invalidate the public
catalog and all Community feed routes through the existing frontend revalidation integration. Inactive creation skips
revalidation.

Updates also return `409` if the checked Community snapshot changes before the database write.

`CommunityService` validates the active name through `TranslationService.findRecord`, which reads the exact namespace,
locale, and key from storage. The required name locale comes from `DEFAULT_LOCALE_ISO` in the Locale module, which also
owns the default for locale selection, translations, Telegram templates, and Calendar text.

`AdminCommunityService` coordinates cache revalidation after Community writes. Collection queries stay in their owning
repositories.

TODO: Add Community deletion in a separate change, including Gig and GigCandidate reference checks and protection
against concurrent assignments. The last remaining Community must not be deleted.

## Community Assignments

A Gig may appear in one or more Community feeds. Assignments are stored at:

```text
Gig.communityIds[]
GigCandidate.gigDraft.communityIds[]
```

Assignments are non-empty, contain no duplicates, and reference existing Communities. New assignments may target only
active Communities. Changing the physical Venues does not silently rewrite Community assignments.

Assignments are explicit snapshots of concrete Community IDs, not live country- or coverage-based rules. A Community
created later is not retroactively added to older Gigs.

Feed cache revalidation maps every assigned Community ID to its `countryIso + slug` route and invalidates all
corresponding feed paths. It also loads inactive assigned Communities so an old feed path can be cleared after a
Community is deactivated.

The bootstrap migration `1793750400000-bootstrap-barcelona-community-assignments` creates the Barcelona Community and
its English `community / barcelona.name` translation when absent, then assigns all historical Gigs and GigCandidates to
it.

## Gig Venue Assignments

A Gig references one or more physical locations:

```text
Gig.venueIds[]
GigCandidate.gigDraft.venueIds[]
```

Approved Gig assignments are non-empty, contain no duplicate IDs, and reference active Venues at creation time. All
Venues assigned to one Gig must belong to the same Locality. A multi-venue festival stores every independently
addressable venue in `venueIds`; the array order does not imply a primary venue.

Approval validates the complete draft and loads `venueIds` through `VenueService`, and rejects missing, unknown,
inactive, duplicate, or cross-Locality assignments before the Gig and approved candidate state are written in one
transaction. Gig persistence stores Venue references as MongoDB ObjectIds and maps them back to opaque string IDs at the
repository boundary.

Public Gig feed reads load every page of Venue assignments in batches and return canonical location data instead of
legacy strings:

```text
Gig response → Locality { id, countryIso, name, qualifier? }
             → Venue[] { id, name }
```

Historical Gigs may continue to display inactive Venues. New assignments still require active Venues. Calendar links and
approval-side Calendar creation use the assigned Locality time zone, all assigned Venue names, and a country name
obtained from `countryIso` through `Intl.DisplayNames`. Both call sites use `DEFAULT_LOCALE_ISO` from the Locale module,
currently `en`. If the runtime has no display name for the selected locale, Calendar text falls back to the ISO code and
the backend logs a warning.

`GigCandidate.gigDraft.communityIds` remains required for every source. Other draft fields remain optional so messenger
suggestions may be incomplete. A web form submission selects one existing Locality and may optionally select one or more
distinct active Venues from that Locality. The Country field is only a Locality catalog filter and is not persisted on
the candidate.

Public and admin GigCandidate creation and admin draft updates omit `gigDraft.endDate` when it equals `gigDraft.date`,
matching the single-day Gig representation. A later end date is preserved; an incomplete admin draft without a start
date keeps its end date.

When the web form does not select a Venue, the candidate stores the selected Locality temporarily at
`GigCandidate.localityId`. When it selects a Venue, the candidate stores `gigDraft.venueIds` and omits the root
`localityId`. The two forms of assignment must never coexist. Approval requires the final physical location to contain a
non-empty `venueIds` array; moderation may replace the temporary Locality assignment with one or more Venues from that
same Locality.

## Migration and Legacy Cleanup

Before deploying the required Community geography fields, run `1795824000000-add-community-locality-geography` in
dry-run mode, inspect its report, and apply it before starting the new backend. Pause Community edits during this
deployment. The explicit assignment is `ES/barcelona` to the sole `ES` Locality named `Barcelona`, initially covering
only that Locality. Missing or ambiguous matches, unconfigured Communities without an explicit mapping, and invalid
existing geography block all writes during preflight. Existing valid geography is preserved, and rerunning the migration
is safe. There is no runtime fallback for unmigrated Communities. The migration is one-way; rollback requires a
deployment rollback and an explicit data migration.

The one-way migration `1794787200000-bootstrap-legacy-location-assignments` mapped the audited legacy Venue strings to
canonical Venue records and created or reused their Localities. It assigned `venueIds` to every Gig, assigned
`gigDraft.venueIds` to candidates with a Venue, and used a temporary `localityId` for incomplete non-approved
candidates. Approved candidates without a usable Venue blocked the migration.

The one-way migration `1795564800000-remove-legacy-gig-location-fields` verifies the catalog relationships before
removing `country`, `city`, and `venue` from Gigs and GigCandidate drafts. It also removes the obsolete `city` and
`country` translation namespaces. Its dry run must report no invalid, missing, duplicate, or cross-Locality Venue
assignments before apply. A verified `mongodump` is required because the removed data is not reconstructed by `down`.

The application does not own or query City or Country collections. If legacy `cities` or `countries` collections still
exist after the catalog-based backend and cleanup migration have been deployed successfully, their document counts are
verified and the collections are dropped manually as an explicit deployment action recorded in the pull request. They
are not dropped by the data cleanup migration.

## Geographic Suggestions

Community geography settings are persisted and editable in administration. The public form applies defaults and coverage
ordering as described in [Public Suggestion Form](#public-suggestion-form); administrative behavior is described in
[Administrative Gig Forms](#administrative-gig-forms). Additional Community recommendations during moderation and
radius-based matching are not implemented.

Coverage affects location defaults and option ordering; it does not infer or rewrite stored Community assignments.
Assignments remain explicit, with manual editorial relevance taking precedence over physical distance.

## Related Module Responsibilities

`LocationModule` owns:

- the static supported Country catalog through `CountryService`
- Locality and Venue persistence through separate repository boundaries

`CommunityModule` owns:

- Community persistence through its repository boundary
- Community lookup by ID and route
- active Community catalog reads
- validation of Community country references through `CountryService`
- validation of default and coverage Locality references through `LocalityService`
- future geography-to-Community suggestion rules and orchestration

Downstream feature modules own their application behavior:

- `GigModule` owns Gig relationships to Communities and Venues
- `GigCandidateModule` owns draft assignments and moderation decisions
- `TelegramUpdatesModule` selects the source Community for incoming suggestions
- `TelegramModule` selects Community-specific delivery destinations
- `DigestModule` creates Community-specific digests
- `GigModule` maps catalog location data into `CalendarModule` events through `GigCalendarService`

Downstream modules depend on the owning application boundary and must not query Location- or Community-owned Mongo
models directly.
