//! Provider wire protocol, identity and capability truth.
mod model;
pub mod plugin;

pub use model::{
    AggregateSearchGroup, AggregateSearchResult, AggregateSearchState, ContentKind, ContentRef,
    PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderFailure,
    ProviderGroupState, ProviderList, ProviderPluginAction, ProviderPluginChange,
    ProviderPluginChangeResult, ProviderPluginInfo, ProviderRouteKind, ProviderTrust,
    RouteDescriptor,
};
