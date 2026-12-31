// The only script inside the page. netlify.toml allows it by its hash, so it must stay the same in every build: what changes is in the data next to it.
export const EARLY_SCRIPT = "if(/^\\/ridemate\\/?$/.test(location.pathname))JSON.parse(document.getElementById('early').textContent).forEach(function(l){document.head.appendChild(Object.assign(document.createElement('link'),l))})";
