(() => {
  function updateRequiredError(input, visible) {
    if (!(input instanceof HTMLInputElement)) return;
    if (!input.closest('[data-console-section="create-user"], form[data-console-required-form="password"]')) return;
    const id = input.dataset.consoleRequiredError;
    if (!id) return;
    const message = document.getElementById(id);
    if (!message || input.closest('.admin-user-form-field') !== message.closest('.admin-user-form-field')) return;

    message.hidden = !visible;
    const described = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((value) => value && value !== id);
    if (visible) {
      input.setAttribute('aria-invalid', 'true');
      described.push(id);
    } else {
      input.removeAttribute('aria-invalid');
    }
    if (described.length) input.setAttribute('aria-describedby', described.join(' '));
    else input.removeAttribute('aria-describedby');
  }

  document.body.addEventListener('invalid', ({ target }) => {
    if (target instanceof HTMLInputElement && target.validity.valueMissing) updateRequiredError(target, true);
  }, true);
  document.body.addEventListener('input', ({ target }) => {
    if (target instanceof HTMLInputElement && !target.validity.valueMissing) updateRequiredError(target, false);
  });
})();
