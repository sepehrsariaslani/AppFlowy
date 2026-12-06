use std::collections::HashSet;

/// Retain each existing target row at most once, in the parent's link order.
pub(crate) fn scoped_related_row_ids(
  linked: Vec<String>,
  live: &HashSet<String>,
) -> impl Iterator<Item = String> + '_ {
  let mut seen = HashSet::new();
  linked
    .into_iter()
    .filter(move |id| live.contains(id) && seen.insert(id.clone()))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn keeps_current_rows_in_link_order_and_deduplicates() {
    let linked = ["second", "removed", "first", "second"].map(str::to_owned).to_vec();
    let live = ["first", "second", "different-parent"].map(str::to_owned).into();
    let visible: Vec<_> = scoped_related_row_ids(linked, &live).collect();
    assert_eq!(visible, ["second", "first"]);
  }

  #[test]
  fn does_not_assume_membership_when_the_target_is_empty() {
    let live = HashSet::new();
    assert!(scoped_related_row_ids(vec!["pending".into()], &live).next().is_none());
  }
}
