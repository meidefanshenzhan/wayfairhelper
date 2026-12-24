chrome.runtime.onMessage.addListener(message => {
  if (message === 'desk') chrome.runtime.openOptionsPage();
});
