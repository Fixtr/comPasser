// The handoff plan form folds its groups; scenarios that fill fields open them all first, as a user would tap each one.
// A rendered form never folds a group again, so one call lasts until the form is rendered anew (reload, remount).
export async function openPlanGroups(page) {
  await page.locator('travel-form details.plan-group').first().waitFor({ state: 'attached' });
  await page.locator('travel-form').evaluateAll(forms => forms.forEach(form =>
    form.shadowRoot.querySelectorAll('details.plan-group').forEach(group => { group.open = true; })));
}
