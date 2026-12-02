# Changelog

## Unreleased

- Restyle the Popup and Options pages with Facebook's interface conventions: system font, gray page, white cards, blue switches.

## 1.0.1 - 2026-11-29

- Hide suggested feed cards that Facebook renders as `div[aria-posinset]` without an `article` role, using the label next to the author name.
- Keep a card only when Facebook shows another activity line above the author, such as a friend commenting on it or being tagged in it; an author row that says "with someone" is not enough, that person is often not a friend.
- A follow or join button alone still marks the card as suggested.
- Never mark a card inside an open dialog, so one misread card cannot blank the post viewer.

## 1.0.0 - 2026-08-24

- Added the first Manifest V3 release.
- Added local settings, statistics, Popup, and Options pages.
- Added all initial content-cleaning rules and live setting updates.
- Added English and Traditional Chinese interface text.
- Added de-identified fixtures and Node built-in tests.
