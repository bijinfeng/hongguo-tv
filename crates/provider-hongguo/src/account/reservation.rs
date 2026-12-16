//! Account reservation implementation over the hongguo Passport protocol.
use super::{AccountService, online::OnlineScope};
use crate::account::{
    AccountError, ReservationMutationRequest, ReservationMutationResult, ReservationQuery,
    ReservationSnapshot,
    passport::{CloudError, PassportClient, PassportError},
    valid_reservation_id,
};
use hongguo_provider_runtime::account::ReservationTargetExt;
use std::time::Duration;
fn read_error(error: CloudError) -> AccountError {
    match error {
        CloudError::IncompleteReservation
        | CloudError::Passport(PassportError::InvalidResponse) => {
            AccountError::ReservationIncomplete
        }
        CloudError::Rejected => AccountError::ReservationRejected,
        CloudError::Passport(PassportError::InvalidInput) => AccountError::InvalidInput,
        CloudError::Passport(
            PassportError::InvalidIdentity | PassportError::MissingCredentials,
        ) => AccountError::IdentityMismatch,
        _ => AccountError::ReservationUnavailable,
    }
}
impl AccountService {
    pub(super) async fn read_reservations(
        &self,
        scope: &mut OnlineScope,
        client: &mut PassportClient,
    ) -> Result<ReservationSnapshot, AccountError> {
        let runtime = self.online.clone();
        let generation = scope.generation;
        let (items, online_total, upcoming_total) = self
            .online_network(
                scope,
                self.online.deadline(),
                client.pull_reservations(move || runtime.current(generation)),
                read_error,
            )
            .await?;
        self.save_online_credential(scope, client.credential())
            .await?;
        self.check_online_scope(scope).await?;
        Ok(ReservationSnapshot {
            owner_id: scope.owner_id.clone(),
            owner_epoch: scope.owner_epoch.clone(),
            items,
            online_total,
            upcoming_total,
        })
    }
    /// Complete both account-list groups after all admitted online account mutations.
    pub async fn reservation_snapshot(
        &self,
        query: ReservationQuery,
    ) -> Result<ReservationSnapshot, AccountError> {
        self.online_scope(
            &query.owner_id,
            &query.owner_epoch,
            AccountError::ReservationLoginRequired,
        )
        .await?;
        let _gate = self.online.gate.clone().lock_owned().await;
        let mut scope = self
            .online_scope(
                &query.owner_id,
                &query.owner_epoch,
                AccountError::ReservationLoginRequired,
            )
            .await?;
        let mut client = self.online.client(scope.credential.clone())?;
        self.read_reservations(&mut scope, &mut client).await
    }
    /// Send one explicit numeric-identity reservation request, then observe without replaying it.
    pub async fn set_reservation(
        &self,
        request: ReservationMutationRequest,
    ) -> Result<ReservationMutationResult, AccountError> {
        if !valid_reservation_id(request.target.id()) {
            return Err(AccountError::InvalidInput);
        }
        self.online_scope(
            &request.owner_id,
            &request.owner_epoch,
            AccountError::ReservationLoginRequired,
        )
        .await?;
        let mutation = self
            .online
            .admit_mutation()
            .map_err(|_| AccountError::ReservationBusy)?;
        let gate = self.online.gate.clone().lock_owned().await;
        let mut scope = self
            .online_scope(
                &request.owner_id,
                &request.owner_epoch,
                AccountError::ReservationLoginRequired,
            )
            .await?;
        let mut client = self.online.client(scope.credential.clone())?;
        let service = self.clone();
        tokio::spawn(async move {
            let (_gate, _mutation) = (gate, mutation);
            match service
                .online_network(
                    &mut scope,
                    Duration::from_secs(25),
                    client.set_reservation_update(request.target.id(), request.enabled),
                    read_error,
                )
                .await
            {
                Ok(()) => {}
                Err(
                    error @ (AccountError::ReservationRejected
                    | AccountError::OwnerChanged
                    | AccountError::InvalidInput
                    | AccountError::IdentityMismatch),
                ) => return Err(error),
                Err(_) => return Err(AccountError::ReservationUncertain),
            }
            let refreshed = client.credential();
            let observed = match service
                .save_online_credential(&scope, refreshed.clone())
                .await
            {
                Ok(()) => {
                    scope.credential = refreshed;
                    service.read_reservations(&mut scope, &mut client).await
                }
                Err(error) => Err(error),
            };
            service.check_online_scope(&scope).await?;
            let (snapshot, reconciliation_error) = match observed {
                Ok(snapshot) => (Some(snapshot), None),
                Err(AccountError::OwnerChanged) => return Err(AccountError::OwnerChanged),
                Err(error) => (None, Some(error.code().into())),
            };
            let confirmed = snapshot.as_ref().is_some_and(|snapshot| {
                let mut unknown = false;
                for item in &snapshot.items {
                    match request.target.observed(item) {
                        Some(true) => return request.enabled,
                        None => unknown = true,
                        Some(false) => {}
                    }
                }
                !request.enabled && !unknown
            });
            Ok(ReservationMutationResult {
                owner_id: request.owner_id,
                owner_epoch: request.owner_epoch,
                target: request.target,
                enabled: request.enabled,
                acknowledged: true,
                confirmed,
                snapshot,
                reconciliation_error,
            })
        })
        .await
        .map_err(|_| AccountError::ReservationUncertain)?
    }
}

#[cfg(test)]
#[path = "reservation/tests.rs"]
mod tests;
