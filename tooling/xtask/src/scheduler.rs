use std::env;
use std::sync::OnceLock;

use crate::cli::PerformanceProfile;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ResourceClass {
    Light,
    Compile,
    Device,
}

impl ResourceClass {
    pub(crate) fn weight(self) -> usize {
        match self {
            Self::Light => 1,
            Self::Compile => 2,
            Self::Device => 4,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct ScheduleBudget {
    pub(crate) max_tasks: usize,
    pub(crate) max_weight: usize,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct SchedulerConfig {
    profile: PerformanceProfile,
    jobs: Option<usize>,
}

static CONFIG: OnceLock<SchedulerConfig> = OnceLock::new();

pub(crate) fn configure(profile: PerformanceProfile, jobs: Option<usize>) {
    let _ = CONFIG.set(SchedulerConfig { profile, jobs });
}

pub(crate) fn cargo_jobs_override() -> Option<usize> {
    if env_value("CARGO_BUILD_JOBS").is_some() {
        return None;
    }
    let config = CONFIG.get().copied()?;
    cargo_jobs_for(config.profile, config.jobs, false)
}

fn cargo_jobs_for(
    profile: PerformanceProfile,
    jobs: Option<usize>,
    has_environment_override: bool,
) -> Option<usize> {
    if has_environment_override {
        return None;
    }
    match profile {
        PerformanceProfile::LowMemory | PerformanceProfile::Balanced => {
            Some(jobs.unwrap_or(2).max(1))
        }
        PerformanceProfile::Throughput => jobs.filter(|value| *value > 0),
    }
}

impl ScheduleBudget {
    pub(crate) fn from_environment(total: usize) -> Self {
        let config = CONFIG.get().copied();
        let requested_tasks = config.and_then(|value| value.jobs).or_else(|| {
            env_value("HONGGUO_TASK_JOBS")
                .or_else(|| env_value("CARGO_BUILD_JOBS"))
                .and_then(|value| value.parse::<usize>().ok())
                .filter(|value| *value > 0)
        });
        let resource_units = env_value("HONGGUO_TASK_RESOURCE_UNITS")
            .and_then(|value| value.parse::<usize>().ok())
            .filter(|value| *value > 0);
        budget_for(
            total,
            config.map(|value| value.profile),
            requested_tasks,
            resource_units,
        )
    }
}

fn budget_for(
    total: usize,
    profile: Option<PerformanceProfile>,
    requested_tasks: Option<usize>,
    resource_units: Option<usize>,
) -> ScheduleBudget {
    let task_limit = |requested: usize| {
        if total == 0 {
            0
        } else {
            requested.clamp(1, total)
        }
    };
    let max_tasks = match profile {
        Some(PerformanceProfile::LowMemory) => task_limit(1),
        Some(PerformanceProfile::Balanced) => requested_tasks.map_or(task_limit(2), task_limit),
        Some(PerformanceProfile::Throughput) | None => requested_tasks.map_or(total, task_limit),
    };
    let max_weight = resource_units.unwrap_or_else(|| match profile {
        Some(PerformanceProfile::LowMemory) => ResourceClass::Compile.weight(),
        Some(PerformanceProfile::Balanced) => {
            max_tasks.saturating_mul(ResourceClass::Compile.weight())
        }
        Some(PerformanceProfile::Throughput) | None => {
            if requested_tasks.is_some() {
                max_tasks.saturating_mul(ResourceClass::Compile.weight())
            } else {
                usize::MAX
            }
        }
    });
    ScheduleBudget {
        max_tasks,
        max_weight,
    }
}

pub(crate) fn env_value(name: &str) -> Option<String> {
    env::vars_os().find_map(|(key, value)| {
        if key.to_string_lossy().eq_ignore_ascii_case(name) {
            Some(value.to_string_lossy().into_owned())
        } else {
            None
        }
    })
}

pub(crate) fn batches<T>(
    items: &[T],
    budget: ScheduleBudget,
    weight: impl Fn(&T) -> usize,
) -> Vec<Vec<usize>> {
    if items.is_empty() {
        return Vec::new();
    }
    let mut result = Vec::new();
    let mut current = Vec::new();
    let mut current_weight: usize = 0;
    for (index, item) in items.iter().enumerate() {
        let item_weight = weight(item).max(1);
        let exceeds_tasks = current.len() >= budget.max_tasks;
        let exceeds_weight =
            !current.is_empty() && current_weight.saturating_add(item_weight) > budget.max_weight;
        if exceeds_tasks || exceeds_weight {
            result.push(std::mem::take(&mut current));
            current_weight = 0;
        }
        current.push(index);
        current_weight = current_weight.saturating_add(item_weight);
    }
    if !current.is_empty() {
        result.push(current);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resource_classes_have_explicit_relative_weights() {
        assert_eq!(ResourceClass::Light.weight(), 1);
        assert_eq!(ResourceClass::Compile.weight(), 2);
        assert_eq!(ResourceClass::Device.weight(), 4);
    }

    #[test]
    fn batches_respect_task_and_resource_limits() {
        let items = [
            ResourceClass::Compile,
            ResourceClass::Light,
            ResourceClass::Device,
        ];
        let batches = batches(
            &items,
            ScheduleBudget {
                max_tasks: 2,
                max_weight: 3,
            },
            |class| class.weight(),
        );
        assert_eq!(batches, vec![vec![0, 1], vec![2]]);
    }

    #[test]
    fn oversized_tasks_still_run_in_their_own_batch() {
        let items = [ResourceClass::Device, ResourceClass::Light];
        let batches = batches(
            &items,
            ScheduleBudget {
                max_tasks: 3,
                max_weight: 1,
            },
            |class| class.weight(),
        );
        assert_eq!(batches, vec![vec![0], vec![1]]);
    }

    #[test]
    fn profiles_choose_predictable_task_budgets() {
        assert_eq!(
            budget_for(4, Some(PerformanceProfile::LowMemory), None, None),
            ScheduleBudget {
                max_tasks: 1,
                max_weight: 2,
            }
        );
        assert_eq!(
            budget_for(4, Some(PerformanceProfile::Balanced), None, None),
            ScheduleBudget {
                max_tasks: 2,
                max_weight: 4,
            }
        );
        assert_eq!(
            budget_for(4, Some(PerformanceProfile::Balanced), Some(1), None),
            ScheduleBudget {
                max_tasks: 1,
                max_weight: 2,
            }
        );
        assert_eq!(
            budget_for(4, Some(PerformanceProfile::Throughput), None, None),
            ScheduleBudget {
                max_tasks: 4,
                max_weight: usize::MAX,
            }
        );
    }

    #[test]
    fn profiles_keep_cargo_threads_inside_the_same_budget() {
        assert_eq!(
            cargo_jobs_for(PerformanceProfile::LowMemory, None, false),
            Some(2)
        );
        assert_eq!(
            cargo_jobs_for(PerformanceProfile::Balanced, Some(1), false),
            Some(1)
        );
        assert_eq!(
            cargo_jobs_for(PerformanceProfile::Throughput, None, false),
            None
        );
        assert_eq!(
            cargo_jobs_for(PerformanceProfile::LowMemory, Some(1), true),
            None
        );
    }
}
