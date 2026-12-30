# NYTimes Page Scroll Fix

Makes Page Up, Page Down (Fn+↑, Fn+↓) and Space scroll a full screen in New York Times articles.

Article pages set `scroll-padding-bottom` to 40% of the window, and Chrome leaves that space out when it works out how far to scroll. This extension sets it back to 0 on `www.nytimes.com`. It's one CSS rule, with no scripts.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.
3. Reload any Times articles that are already open.
