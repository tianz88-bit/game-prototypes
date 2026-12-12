# Tidebound

## Design direction
A mobile turn-based tactics experiment with two 3×3 boards. The design goal is to plan a party round and form a tic-tac-toe attack line. Use replaceable portraits. Publish through the games hub.

## Combat
Enemies commit first. Show locked hits and possible areas. Assign each standing hero one order. A hero can attack a tile in range, move to free ground on the crew board, or guard in place. Players can revise orders until Engage.

Resolve movement, guards, crew attacks and surviving enemy attacks in that order. Three targets in a row, column or diagonal in one plan form a chain. A guard on that line cancels the chain. Each affected hit receives its attacker’s multiplier once. A defeated attacker cannot contribute to retaliation. Clear orders at round end. Spend a supply for an unfinished round.

## Prototype decisions
Reef, Gale and Ember have distinct reaches and strengths. The expedition lasts three waves. The first wave opens with a predictable enemy line. Later waves introduce enemies with shared HP across several tiles, armor and hollow spaces. Potions, boosts, supplies, revivals, relics and party XP support combat. Save the run locally. Encounter layouts, names, balance and equipment are provisional.

## Out of scope
Story, final art and audio, multiplayer, accounts and a full inventory economy.
