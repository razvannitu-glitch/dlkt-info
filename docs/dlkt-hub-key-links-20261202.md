# DLKT INFO: useful information and purposeful connections

Status: product and architecture proposal, prepared 2 December 2026. This document does not deploy a feature, activate a provider, migrate a database, send notifications or private messages, or authorize spending.

The sole target public identity is https://www.dlkt.info/. The owner's current instruction includes moving the project's email identities to @dlkt.info. Actual mailbox provisioning, sender authentication and delivery verification remain separate operational requirements; replacing an address in code does not establish a working mailbox.

## Verified baseline

The inspected main commit is 2cb456c1a96bb0b2aab1e149b2ae26945f5f0f6a. The inspected domain/mobile candidate is draft PR #165, head 24ff82ef0e53fefc159ae26d7579a52325917a51. Statements below describe inspected code, not universal live availability.

DLKT NF already exists in source/src/iceo/news-edition-order.ts. It selects one grouped story from each active category in a global round. Geography does not restart a round. Editorial priority selects among eligible category heads; publisher diversity breaks equal editorial evidence. Extend this mechanism instead of creating another feed engine.

source/src/iceo/story-grouping.ts preserves a story identity independently of its representative publisher. category-follow.ts and follow-stories.ts already provide checked change tracking and cross-category deduplication. Their bounded rules are not proof of complete semantic deduplication across every language.

editorial-ranking.ts uses developmentPriority values from 0 to 3, based partly on headline patterns, many in English. Its comments explicitly distinguish editorial hints from measured impact or independent corroboration. Multilingual ranking evaluation and better supported signals are necessary before claiming comprehensive global prioritization.

WalletProfile already contains private interests, locale, timezone, cityId and localNeeds. daily/interests.ts provides interest groups. Existing connections/* concerns external service authorization, not relationships between people. SourceRegistry and source-acquisition-gateway.ts already supply source authorization, expiry, bounded collection reservations, validators and checkpoints.

Translation remains a separate disabled candidate in draft PR #163, inspected head f76f0e2307c73d2c124fe936ef67be3022759969. Its scope is an existing title and available excerpt with provenance and bounded authorization, not every publisher's full article. This proposal does not activate it.

## Product decision

The intended value is a short path from relevant information to understanding, useful follow-up and a concrete outcome. More sources should improve coverage and usefulness, not merely increase scrolling.

Aggregation and common-interest discovery are established capabilities. [Ground News](https://ground.news/about) groups coverage of the same event. [Inoreader](https://www.inoreader.com/features/filters) offers duplicate filters. [Bluesky Starter Packs](https://bsky.social/about/blog/06-26-2024-starter-packs) combine recommended people and custom feeds. DLKT's proposed differentiation is the combination of trustworthy context, explicit intent and complementary contribution. Its commercial distinctiveness is a hypothesis requiring user validation, not a proven uniqueness claim.

A topic dossier should work for one person before any social participation exists. It brings together the original sources, saved information and meaningful changes since the last acknowledged visit. A correction, new development and additional coverage should be distinguishable. An unavailable source must not look current, and another translation must not create another event.

Reading language, source language and geography remain separate. A reader in Italy can choose Romanian, follow Italian local information and independently follow another country. Translation reuse should bind the exact original revision and target language, with invalidation when content or permission changes.

## Key Links: proposed connection mechanism

Key Links is a working product name. A shared interest establishes relevance; a compatible purpose and useful contribution justify a suggestion. The user explicitly declares what they want to understand or do, what they can contribute and whether they are currently available.

The first version uses a deliberately selected, nonsensitive subset of interests for discovery. Private reading history, connected email, contacts, location history and social accounts do not silently become matching inputs. Claims of expertise remain self-described unless separately verified; an external account connection does not establish expertise.

An example journey starts with a reader following specialty coffee and seeking local roaster recommendations. Another participant explicitly offers home-brewing experience and comparison notes. DLKT explains the common subject, relevant contribution and current purpose. Both accept before direct interaction opens. Their small shared space can retain attributed recommendations, compare resources or coordinate a tasting. The intended outcome is something useful accomplished, not another follower count.

Discovery belongs within topic details or an existing follow flow, rather than adding multiple social buttons to every news card. Suggestions display explicit reasons, not invented compatibility percentages. Invitations carry a subject and purpose, have expiry, and cannot grant contact access before reciprocal acceptance.

Language compatibility can support participation without requiring the same nationality. City matching is optional and uses the city deliberately shared for that purpose. Withdrawal, blocking or intent expiry invalidates outstanding recommendations and invitations. No suitable participant means no fabricated suggestion. The dossier still provides personal utility.

## Code and data boundaries

Reuse current identity, account synchronization, topics, source registry, story identity, NF ordering and acquisition controls. Keep the existing provider-connections module distinct from a new, narrowly scoped people-discovery module.

Proposed entities are a limited discovery profile, an explicit intent, an invitation and a shared topic space. They are design concepts, not existing database tables. Separate the private preference record from the discoverable projection. Each field needs a purpose, visibility rule and deletion path. Server authorization derives participants from verified identity, never an owner supplied by the browser.

Matching first enforces eligibility, consent, blocking, intent freshness and scope. Only then does it compare shared topics and complementary contributions. Cache keys and reads must include current consent/relationship revisions so cached suggestions cannot restore withdrawn visibility. Do not introduce a separate graph database or a second orchestration layer without a demonstrated requirement.

New source adapters should use existing reservation, conditional retrieval, expiry and admission mechanisms. Preserve original URLs, source attribution, rights and failure states. Public source content and private account content require separate authorization and projections.

For database enforcement, follow the current [Supabase Row Level Security documentation](https://supabase.com/docs/guides/database/postgres/row-level-security). Policies and server checks require actual isolation tests; documentation alone is not evidence of protection.

## Acceptance and rollout

First complete canonical identity, authentication, reading-language behavior and mobile presentation. Next deliver the useful individual topic dossier. Pilot voluntary connections only after that experience is reliable. Public chat, unrestricted messaging, transferable points, a universal reputation score and a broad marketplace are outside the first increment.

Meaningful tests must show that nonparticipants are undiscoverable, private fields cannot be enumerated, blocks apply in both directions, expired invitations cannot be accepted, and consent withdrawal invalidates cached results. Include another-owner access, simultaneous accept/block, delayed responses after logout, translated duplicates, different events with similar titles and unavailable sources. Check the real mobile path, not only isolated functions.

Measure useful information found, time to first useful item, material duplicates, language errors, freshness and delivery cost. For connections, measure reciprocal acceptance, recipient-confirmed useful contributions, completed outcomes and blocking/reporting. Establish baselines before setting targets. No audience, conversion, revenue or return-on-investment result is asserted here.

Potential paid value includes advanced monitoring, collections and work tools for readers, and original-content/profile tools for creators. Editorial placement and unsolicited access to people should not be sold. Prices, provider costs and willingness to pay require validation before activation. Basic personal usefulness and voluntary connections should create value before monetization complexity is added.
