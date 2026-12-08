# Portal to GitHub

This Chromium Manifest V3 extension saves manually entered and accepted portal solutions to a private GitHub repository. Solutions use paths such as `Python/two-sum.py`.

## Load the extension

1. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
2. Select this `portal-to-github` directory.
3. Open **Settings** from the extension popup. Enter an existing private repository as `owner/repository`. Initialize it with a README so it has a default branch.
4. Create a fine-grained personal access token in GitHub. Select only the destination repository and grant **Contents: Read and write**. Paste the token into Settings, enable uploads, and save.
5. In the popup, enter a title, language, and code, then choose **Push to GitHub**.

Uploads start disabled. Turning them off pauses queued retries. Settings, the token, and pending solution code are stored locally in the browser profile. When GitHub rejects an expired token, replace it in Settings and use **Retry** in the upload history.

The extension compares the current GitHub file to the submitted bytes. Identical files are skipped, and changed files are updated using their current SHA. Reusing the same normalized title and language targets the same file. A newer manual push for that destination replaces any older pending upload.

## Development

Run `npm test` with Node.js 20 or newer. The tests use mocked GitHub requests and require no credentials.


## Connect your college portal

1. Sign in to your college portal and open a coding problem with a visible judge result. The BMSCE address is shown as an example.
2. In extension Settings, enter your portal URL. Click **Pick** beside each field and grant Chrome access when prompted. Click the highlighted title, full code field, language control, graded Submit button, and verdict on the problem page. If several portal tabs are open, select the problem tab in Settings. You can also enter CSS selectors directly. Set the accepted and pending result labels to match the portal.
3. Save the portal and grant Chrome access to that host. Reload the coding page. Leave automatic push off while verifying selectors using **Read current problem** in the popup.
4. Once the preview shows the full code, turn on automatic push in the portal settings, enable uploads in GitHub settings, and reload the coding page again. Submit one solution at a time. Open the popup to see the detection and upload status.

The detector captures code on click and waits for a new accepted verdict on the same problem page. This works with a result updated in place and a full source field in the main document. Pages that redirect to a results page, embedded editors, and virtualized editors such as Monaco or Ace need a portal-specific adapter. Use manual push if capture is incomplete. The signed-in BMSCE coding page has yet to be verified.
