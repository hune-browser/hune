// The four steps of the showcase (components/sections/Features.js). Each stage is made of real captures of the browser
// (content/matrix.json, built from the Windows test run by scripts/matrix.mjs); `first` is the capture shown without JavaScript.
export const features = [
  { name: 'Tabs', kind: 'tabs', first: 'tabs-0', alt: 'The Hune window: a vertical tab list beside the page. Click a tab to open it.', text: 'Your tabs run down the side. Click one to open it, close it, or start a new one. Hidden tabs are throttled and idle ones sleep and give their memory back.' },
  { name: 'Spaces', kind: 'spaces', first: 'space-0', alt: 'The Hune window in the Personal space. Click a dot at the bottom of the tab list to change space.', text: 'One space for work, one for the rest. Each has its own colour and tabs, and can keep its own cookies and sign-ins. Click a dot to change space.' },
  { name: 'Compact mode', kind: 'compact', first: 'side-full', alt: 'The Hune window with its full tab list. Use the buttons to fold it to icons or hide it.', text: 'Fold the tab list to icons, or hide it and let the page take the whole window. Ctrl+B does it from the keyboard.' },
  { name: 'Colour', kind: 'colour', first: 'edit-dusk', alt: 'The real Edit space card, with its colour palette. Click a colour to see the window take it.', text: 'Every space has a colour, picked in the space card: the sidebar and the window frame take it. Day or night follows the page. Mods and extensions run on top: Firefox extensions as they are, mods as CSS files.' },
];
