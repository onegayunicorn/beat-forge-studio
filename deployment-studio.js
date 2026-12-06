const API_ROOT = 'https://api.github.com';
const APP_FILES = [
  'index.html',
  'styles.css',
  'main.js',
  'matrix-studio.js',
  'melody-matrix.js',
  'page-navigation.js',
  'voice-studio.js',
  'adult-studio.js',
  'deployment-studio.js',
  'locales/en.json',
  'miniapp.i18n.json',
  'manifest.webmanifest',
  'service-worker.js',
  'app-icon.svg',
];

export async function initStandaloneI18n() {
  if (window.miniappI18n?.t) return;
  try {
    const response = await fetch(new URL('./locales/en.json', import.meta.url), { cache: 'no-store' });
    if (!response.ok) throw new Error('Catalog unavailable');
    const catalog = await response.json();
    const translate = (key, values = {}) => {
      const value = String(key).split('.').reduce((node, part) => node?.[part], catalog);
      if (typeof value !== 'string') return key;
      return value.replace(/\{([^{}]+)\}/g, (match, name) => String(values?.[name] ?? match));
    };
    window.miniappI18n = { t: translate };
    document.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = translate(element.getAttribute('data-i18n'));
    });
    [
      ['data-i18n-placeholder', 'placeholder'],
      ['data-i18n-title', 'title'],
      ['data-i18n-alt', 'alt'],
      ['data-i18n-aria-label', 'aria-label'],
    ].forEach(([marker, attribute]) => {
      document.querySelectorAll(`[${marker}]`).forEach((element) => {
        element.setAttribute(attribute, translate(element.getAttribute(marker)));
      });
    });
  } catch (error) {
    window.miniappI18n = { t: (key) => key };
  }
}

function makeError(status, network = false) {
  const error = new Error('GitHub request failed');
  error.status = status;
  error.network = network;
  return error;
}

async function githubRequest(path, accessToken, options = {}) {
  const { body, ...requestOptions } = options;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${accessToken}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      ...requestOptions,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  } catch (error) {
    throw makeError(0, true);
  }
  let data = {};
  try {
    const raw = await response.text();
    data = raw ? JSON.parse(raw) : {};
  } catch (error) {
    data = {};
  }
  if (!response.ok) throw makeError(response.status);
  return data;
}

function validOwner(owner) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(owner);
}

function validRepo(repo) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(repo) && !repo.includes('..') && !repo.endsWith('.git');
}

function validBranch(branch) {
  return /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch)
    && !branch.includes('..') && !branch.includes('//') && !branch.endsWith('/') && !branch.endsWith('.');
}

export function initDeploymentStudio() {
  const $ = (id) => document.getElementById(id);
  const connectButton = $('githubConnectButton');
  if (!connectButton) return;

  const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
  const state = { auth: null, busy: false, installPrompt: null };
  const setText = (id, key, values, type = '') => {
    const element = $(id);
    if (!element) return;
    element.textContent = t(key, values);
    element.classList.toggle('success', type === 'success');
    element.classList.toggle('error', type === 'error');
  };

  function updateControls() {
    const connected = Boolean(state.auth);
    connectButton.hidden = connected;
    $('githubDisconnectButton').hidden = !connected;
    ['githubOwner', 'githubRepo', 'githubBranch', 'githubToken'].forEach((id) => {
      $(id).disabled = connected || state.busy;
    });
    connectButton.disabled = state.busy;
    $('githubDisconnectButton').disabled = state.busy;
    $('githubPushButton').disabled = !connected || state.busy;
    $('githubPagesButton').disabled = !connected || state.busy;
    $('publisherPanel').setAttribute('aria-busy', String(state.busy));
  }

  function forgetAuthorization(messageKey = 'publisher.notConnected') {
    if (state.auth) state.auth.token = '';
    state.auth = null;
    $('githubToken').value = '';
    $('githubCommitLink').hidden = true;
    $('githubPagesLink').hidden = true;
    setText('githubStatus', messageKey);
    updateControls();
  }

  function targetFromForm() {
    const owner = $('githubOwner').value.trim();
    const repo = $('githubRepo').value.trim();
    const branch = $('githubBranch').value.trim();
    if (!validOwner(owner) || !validRepo(repo)) {
      const error = new Error();
      error.messageKey = 'publisher.errors.invalidTarget';
      throw error;
    }
    if (branch && !validBranch(branch)) {
      const error = new Error();
      error.messageKey = 'publisher.errors.invalidBranch';
      throw error;
    }
    return { owner, repo, branch };
  }

  function errorMessage(error, context) {
    if (error?.messageKey) return t(error.messageKey);
    if (error?.network) return t('publisher.errors.network');
    if (error?.status === 401) return t('publisher.errors.invalidToken');
    if (error?.status === 403) {
      return t(context === 'pages' ? 'publisher.errors.pagesPermission' : 'publisher.errors.contentPermission');
    }
    if (error?.status === 404) {
      return t(context === 'connect' ? 'publisher.errors.repoNotFound' : 'publisher.errors.branchNotFound');
    }
    return t(context === 'pages' ? 'publisher.errors.pagesFailed' : context === 'push' ? 'publisher.errors.pushFailed' : 'publisher.errors.generic');
  }

  async function connect() {
    const accessToken = $('githubToken').value.trim();
    if (!accessToken) {
      setText('githubStatus', 'publisher.errors.tokenRequired', undefined, 'error');
      return;
    }
    state.busy = true;
    updateControls();
    setText('githubStatus', 'publisher.connecting');
    try {
      const target = targetFromForm();
      const user = await githubRequest('/user', accessToken);
      const repository = await githubRequest(`/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`, accessToken);
      if (repository.permissions?.push === false) {
        const error = new Error();
        error.messageKey = 'publisher.errors.contentPermission';
        throw error;
      }
      const branch = target.branch || repository.default_branch || 'main';
      if (!validBranch(branch)) {
        const error = new Error();
        error.messageKey = 'publisher.errors.invalidBranch';
        throw error;
      }
      state.auth = {
        token: accessToken,
        owner: target.owner,
        repo: target.repo,
        branch,
        user: user.login || 'GitHub user',
        repository,
      };
      $('githubToken').value = '';
      $('githubBranch').value = branch;
      $('githubCommitLink').hidden = true;
      $('githubPagesLink').hidden = true;
      setText('githubStatus', 'publisher.connected', {
        user: state.auth.user,
        repo: repository.full_name || `${target.owner}/${target.repo}`,
        branch,
      }, 'success');
    } catch (error) {
      state.auth = null;
      $('githubToken').value = '';
      setText('githubStatus', errorMessage(error, 'connect'), undefined, 'error');
    } finally {
      state.busy = false;
      updateControls();
    }
  }

  async function readAppFiles() {
    const paths = [...APP_FILES, '.nojekyll'];
    return Promise.all(paths.map(async (path) => {
      if (path === '.nojekyll') return { path, content: '' };
      let response;
      try {
        response = await fetch(new URL(`./${path}`, import.meta.url), {
          cache: 'no-store',
          credentials: 'same-origin',
          referrerPolicy: 'same-origin',
        });
      } catch (error) {
        const failure = new Error();
        failure.messageKey = 'publisher.errors.sourceMissing';
        failure.values = { name: path };
        throw failure;
      }
      if (!response.ok) {
        const failure = new Error();
        failure.messageKey = 'publisher.errors.sourceMissing';
        failure.values = { name: path };
        throw failure;
      }
      const content = await response.text();
      if (new TextEncoder().encode(content).byteLength > 900000) {
        const failure = new Error();
        failure.messageKey = 'publisher.errors.fileTooLarge';
        failure.values = { name: path };
        throw failure;
      }
      return { path, content };
    }));
  }

  function branchApiPath(branch) {
    return branch.split('/').map(encodeURIComponent).join('/');
  }

  async function pushFiles() {
    if (!state.auth || state.busy) return;
    const message = $('githubCommitMessage').value.trim();
    if (!message) {
      setText('githubStatus', 'publisher.errors.commitRequired', undefined, 'error');
      return;
    }
    state.busy = true;
    updateControls();
    setText('githubStatus', 'publisher.pushing');
    try {
      const { token, owner, repo, branch } = state.auth;
      const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
      const branchPath = branchApiPath(branch);
      const ref = await githubRequest(`${base}/git/ref/heads/${branchPath}`, token);
      const parent = await githubRequest(`${base}/git/commits/${encodeURIComponent(ref.object.sha)}`, token);
      const files = await readAppFiles();
      const tree = await githubRequest(`${base}/git/trees`, token, {
        method: 'POST',
        body: {
          base_tree: parent.tree.sha,
          tree: files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', content: file.content })),
        },
      });
      const commit = await githubRequest(`${base}/git/commits`, token, {
        method: 'POST',
        body: { message, tree: tree.sha, parents: [ref.object.sha] },
      });
      await githubRequest(`${base}/git/refs/heads/${branchPath}`, token, {
        method: 'PATCH',
        body: { sha: commit.sha, force: false },
      });
      const commitUrl = commit.html_url || `https://github.com/${owner}/${repo}/commit/${commit.sha}`;
      $('githubCommitLink').href = commitUrl;
      $('githubCommitLink').textContent = t('publisher.commitLink', { sha: String(commit.sha || '').slice(0, 7) });
      $('githubCommitLink').hidden = false;
      setText('githubStatus', 'publisher.pushed', { count: files.length, sha: String(commit.sha || '').slice(0, 7) }, 'success');
    } catch (error) {
      const messageText = error?.messageKey
        ? t(error.messageKey, error.values)
        : errorMessage(error, 'push');
      $('githubStatus').textContent = messageText;
      $('githubStatus').classList.remove('success');
      $('githubStatus').classList.add('error');
    } finally {
      state.busy = false;
      updateControls();
    }
  }

  function pagesUrlFor(owner, repository) {
    const ownerName = String(owner).toLowerCase();
    const repoName = String(repository).toLowerCase();
    return repoName === `${ownerName}.github.io`
      ? `https://${ownerName}.github.io/`
      : `https://${ownerName}.github.io/${encodeURIComponent(repository)}/`;
  }

  async function hostOnPages() {
    if (!state.auth || state.busy) return;
    state.busy = true;
    updateControls();
    $('githubPagesLink').hidden = true;
    setText('githubPagesStatus', 'publisher.hosting');
    try {
      const { token, owner, repo, branch } = state.auth;
      const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pages`;
      const source = { branch, path: '/' };
      let page;
      try {
        page = await githubRequest(endpoint, token);
      } catch (error) {
        if (error?.status !== 404) throw error;
        page = await githubRequest(endpoint, token, {
          method: 'POST',
          body: { build_type: 'legacy', source },
        });
      }
      const sourcePath = page.source?.path;
      const isRoot = sourcePath === '/' || sourcePath === 'root' || !sourcePath;
      if (page.build_type !== 'legacy' || page.source?.branch !== branch || !isRoot) {
        page = await githubRequest(endpoint, token, {
          method: 'PUT',
          body: { build_type: 'legacy', source },
        });
      }
      const hostedUrl = page.html_url || pagesUrlFor(owner, repo);
      $('githubPagesLink').href = hostedUrl;
      $('githubPagesLink').textContent = t('publisher.openHosted');
      $('githubPagesLink').hidden = false;
      setText('githubPagesStatus', 'publisher.pagesConfigured', { url: hostedUrl }, 'success');
    } catch (error) {
      setText('githubPagesStatus', errorMessage(error, 'pages'), undefined, 'error');
    } finally {
      state.busy = false;
      updateControls();
    }
  }

  function setupInstallPrompt() {
    const installButton = $('pwaInstallButton');
    const installed = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
    if (installed) setText('pwaStatus', 'publisher.pwa.installed', undefined, 'success');
    else setText('pwaStatus', 'publisher.pwa.instructions');
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      state.installPrompt = event;
      setText('pwaStatus', 'publisher.pwa.ready', undefined, 'success');
    });
    window.addEventListener('appinstalled', () => {
      state.installPrompt = null;
      setText('pwaStatus', 'publisher.pwa.installed', undefined, 'success');
    });
    installButton.addEventListener('click', async () => {
      if (!state.installPrompt) {
        setText('pwaStatus', 'publisher.pwa.instructions');
        return;
      }
      const prompt = state.installPrompt;
      state.installPrompt = null;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        setText('pwaStatus', choice?.outcome === 'accepted' ? 'publisher.pwa.installed' : 'publisher.pwa.dismissed');
      } catch (error) {
        setText('pwaStatus', 'publisher.pwa.failed', undefined, 'error');
      }
    });
  }

  async function registerOfflineCache() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext || window.top !== window.self) {
      setText('pwaStatus', 'publisher.pwa.hostedOnly');
      return;
    }
    try {
      await navigator.serviceWorker.register(new URL('./service-worker.js', import.meta.url), {
        scope: new URL('./', import.meta.url).pathname,
      });
      setText('pwaStatus', 'publisher.pwa.cacheReady');
    } catch (error) {
      setText('pwaStatus', 'publisher.pwa.hostedOnly');
    }
  }

  connectButton.addEventListener('click', connect);
  $('githubDisconnectButton').addEventListener('click', () => forgetAuthorization());
  $('githubPushButton').addEventListener('click', pushFiles);
  $('githubPagesButton').addEventListener('click', hostOnPages);
  ['githubOwner', 'githubRepo', 'githubBranch'].forEach((id) => {
    $(id).addEventListener('input', () => {
      if (state.auth) forgetAuthorization('publisher.targetChanged');
    });
  });
  const avatar = $('githubAvatar');
  avatar.addEventListener('error', () => {
    avatar.hidden = true;
    $('githubAvatarFallback').hidden = false;
  }, { once: true });
  setupInstallPrompt();
  void registerOfflineCache();
  window.addEventListener('pagehide', () => {
    if (state.auth) state.auth.token = '';
    state.auth = null;
  }, { once: true });
  updateControls();
}
