const PAGE_IDS = ['beat', 'music', 'voice', 'adult', 'export', 'publish'];

export function initPageNavigation({ t = (key) => key } = {}) {
  const pages = new Map(
    Array.from(document.querySelectorAll('[data-app-page]'), (page) => [page.dataset.appPage, page]),
  );
  const navButtons = Array.from(document.querySelectorAll('[data-page-target]'));
  const floatingOrder = [];
  let activePage = PAGE_IDS.find((id) => pages.get(id) && !pages.get(id).hidden) || 'beat';

  function removeFloating(id) {
    const index = floatingOrder.indexOf(id);
    if (index >= 0) floatingOrder.splice(index, 1);
  }

  function bringToFront(id) {
    if (!floatingOrder.includes(id)) return;
    removeFloating(id);
    floatingOrder.push(id);
    render();
  }

  function render() {
    PAGE_IDS.forEach((id) => {
      const page = pages.get(id);
      if (!page) return;
      const isFloating = floatingOrder.includes(id);
      const isActive = id === activePage && !isFloating;
      page.hidden = !isActive && !isFloating;
      page.classList.toggle('active', isActive);
      page.classList.toggle('is-floating', isFloating);
      page.setAttribute('aria-hidden', String(page.hidden));

      const checkbox = page.querySelector(`[data-float-toggle="${id}"]`);
      if (checkbox && checkbox.checked !== isFloating) checkbox.checked = isFloating;
      page.querySelector('.page-float-toggle')?.classList.toggle('is-floating', isFloating);
      const closeButton = page.querySelector(`[data-page-close="${id}"]`);
      if (closeButton) closeButton.hidden = !isFloating;

      if (isFloating) {
        const stack = floatingOrder.indexOf(id);
        const name = t(`navigation.titles.${id}`);
        page.setAttribute('role', 'dialog');
        page.setAttribute('aria-modal', 'false');
        page.setAttribute('aria-label', t('navigation.floatingLabel', { name }));
        page.style.setProperty('--floating-offset', `${stack * 16}px`);
        page.style.zIndex = String(30 + stack);
      } else {
        page.removeAttribute('role');
        page.removeAttribute('aria-modal');
        page.removeAttribute('aria-label');
        page.style.removeProperty('--floating-offset');
        page.style.removeProperty('z-index');
      }
    });

    navButtons.forEach((button) => {
      const selected = button.dataset.pageTarget === activePage;
      button.classList.toggle('active', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function selectPage(id) {
    if (!pages.has(id)) return;
    removeFloating(id);
    activePage = id;
    render();
  }

  function toggleFloating(id, shouldFloat) {
    if (!pages.has(id)) return;
    if (shouldFloat) {
      if (!floatingOrder.includes(id)) floatingOrder.push(id);
      if (activePage === id) {
        const nextPage = PAGE_IDS.find((candidate) => candidate !== id && !floatingOrder.includes(candidate));
        if (nextPage) activePage = nextPage;
      }
    } else {
      removeFloating(id);
    }
    render();
  }

  navButtons.forEach((button) => {
    button.addEventListener('click', () => selectPage(button.dataset.pageTarget));
  });

  PAGE_IDS.forEach((id) => {
    const page = pages.get(id);
    if (!page) return;
    page.querySelector(`[data-float-toggle="${id}"]`)?.addEventListener('change', (event) => {
      toggleFloating(id, event.currentTarget.checked);
    });
    page.querySelector(`[data-page-close="${id}"]`)?.addEventListener('click', () => toggleFloating(id, false));
    page.addEventListener('pointerdown', () => bringToFront(id), true);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && floatingOrder.length) {
      toggleFloating(floatingOrder[floatingOrder.length - 1], false);
    }
  });

  render();
  return {
    selectPage,
    audit() {
      const complete = PAGE_IDS.every((id) => {
        const page = pages.get(id);
        return page
          && page.querySelector(`[data-float-toggle="${id}"]`)
          && page.querySelector(`[data-page-close="${id}"]`);
      });
      return [
        { name: t('navigation.auditPages'), passed: pages.size === PAGE_IDS.length && navButtons.length === PAGE_IDS.length },
        { name: t('navigation.auditFloat'), passed: complete },
      ];
    },
  };
}
