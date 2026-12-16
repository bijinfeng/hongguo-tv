//! Account-owned online follow membership. No local library or offline write queue.
use super::{AccountService, online::OnlineScope};
use crate::account::{
    AccountError, FollowMutationRequest, FollowMutationResult, FollowQuery, FollowSnapshot,
    passport::{CloudError, PassportClient, PassportError},
};
use std::time::Duration;

fn read_error(error: CloudError) -> AccountError {
    match error {
        CloudError::IncompleteFollow | CloudError::Passport(PassportError::InvalidResponse) => {
            AccountError::FollowIncomplete
        }
        CloudError::Rejected => AccountError::FollowRejected,
        CloudError::Passport(PassportError::InvalidInput) => AccountError::InvalidInput,
        CloudError::Passport(
            PassportError::InvalidIdentity | PassportError::MissingCredentials,
        ) => AccountError::IdentityMismatch,
        _ => AccountError::FollowUnavailable,
    }
}

impl AccountService {
    pub(super) async fn read_follow(
        &self,
        scope: &mut OnlineScope,
        client: &mut PassportClient,
    ) -> Result<FollowSnapshot, AccountError> {
        let runtime = self.online.clone();
        let generation = scope.generation;
        let items = self
            .online_network(
                scope,
                self.online.deadline(),
                client.pull_follow(move || runtime.current(generation)),
                read_error,
            )
            .await?;
        self.save_online_credential(scope, client.credential())
            .await?;
        self.check_online_scope(scope).await?;
        Ok(FollowSnapshot {
            owner_id: scope.owner_id.clone(),
            owner_epoch: scope.owner_epoch.clone(),
            items,
        })
    }

    /// Read complete authenticated membership after any previously admitted follow mutation.
    pub async fn follow_snapshot(
        &self,
        query: FollowQuery,
    ) -> Result<FollowSnapshot, AccountError> {
        // Reject obsolete/guest requests before waiting, then capture again under the gate.
        self.online_scope(
            &query.owner_id,
            &query.owner_epoch,
            AccountError::FollowLoginRequired,
        )
        .await?;
        let _gate = self.online.gate.clone().lock_owned().await;
        let mut scope = self
            .online_scope(
                &query.owner_id,
                &query.owner_epoch,
                AccountError::FollowLoginRequired,
            )
            .await?;
        let mut client = self.online.client(scope.credential.clone())?;
        self.read_follow(&mut scope, &mut client).await
    }

    /// Send one explicit online desired state. Losing the caller never replays the write.
    pub async fn set_follow(
        &self,
        request: FollowMutationRequest,
    ) -> Result<FollowMutationResult, AccountError> {
        if !super::super::passport::valid_id(&request.series_id) {
            return Err(AccountError::InvalidInput);
        }
        let query = FollowQuery {
            owner_id: request.owner_id.clone(),
            owner_epoch: request.owner_epoch.clone(),
        };
        self.online_scope(
            &query.owner_id,
            &query.owner_epoch,
            AccountError::FollowLoginRequired,
        )
        .await?;
        let mutation = self
            .online
            .admit_mutation()
            .map_err(|_| AccountError::FollowBusy)?;
        let gate = self.online.gate.clone().lock_owned().await;
        let mut scope = self
            .online_scope(
                &query.owner_id,
                &query.owner_epoch,
                AccountError::FollowLoginRequired,
            )
            .await?;
        let mut client = self.online.client(scope.credential.clone())?;
        let service = self.clone();
        tokio::spawn(async move {
            let (_gate, _mutation) = (gate, mutation);
            let sent = service
                .online_network(
                    &mut scope,
                    Duration::from_secs(25),
                    client.set_follow_update(&request.series_id, request.enabled),
                    read_error,
                )
                .await;
            match sent {
                Ok(()) => {}
                Err(
                    error @ (AccountError::FollowRejected
                    | AccountError::OwnerChanged
                    | AccountError::InvalidInput
                    | AccountError::IdentityMismatch),
                ) => return Err(error),
                Err(_) => return Err(AccountError::FollowUncertain),
            }
            let refreshed = client.credential();
            let observed = match service
                .save_online_credential(&scope, refreshed.clone())
                .await
            {
                Ok(()) => {
                    scope.credential = refreshed;
                    service.read_follow(&mut scope, &mut client).await
                }
                Err(error) => Err(error),
            };
            service.check_online_scope(&scope).await?;
            let (snapshot, reconciliation_error) = match observed {
                Ok(snapshot) => (Some(snapshot), None),
                Err(AccountError::OwnerChanged) => return Err(AccountError::OwnerChanged),
                Err(error) => (None, Some(error.code().to_owned())),
            };
            let confirmed = snapshot.as_ref().is_some_and(|s| {
                s.items
                    .iter()
                    .any(|item| item.series_id == request.series_id)
                    == request.enabled
            });
            Ok(FollowMutationResult {
                owner_id: request.owner_id,
                owner_epoch: request.owner_epoch,
                series_id: request.series_id,
                enabled: request.enabled,
                acknowledged: true,
                confirmed,
                snapshot,
                reconciliation_error,
            })
        })
        .await
        .map_err(|_| AccountError::FollowUncertain)?
    }
}

#[cfg(test)]
#[path = "follow/tests.rs"]
pub(super) mod tests;
