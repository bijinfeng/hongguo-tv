# Spec Delta

## REMOVED Requirements

### Requirement: Website results can continue in order

**Reason**: Product search now uses the anonymous App source, whose continuation is an opaque cursor instead of a consumed website page offset.

**Migration**: Use the replacement requirement below; website pagination remains available only through explicit diagnostics.

## ADDED Requirements

### Requirement: Search results can continue in order

The application SHALL offer continuation only for a ready search with more results and an advancing App cursor. It MUST retain the query and source, append distinct drama identities in response order, and allow only one continuation at a time.

#### Scenario: Append the next App page

- **WHEN** a viewer requests more results from a ready App search
- **THEN** the request uses the opaque cursor unchanged and the App source
- **AND** existing results remain in place, duplicate identities are omitted and newly encountered dramas follow them

#### Scenario: Terminal or invalid continuation

- **WHEN** the source reports no further page or a cursor fails to advance
- **THEN** no automatic request loop occurs and a nonadvancing cursor is surfaced as an explicit failure without replacing usable results
