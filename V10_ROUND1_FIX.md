# v10 Round 1 parser fix

- Recovers a first round when CS:GO logging starts after that round has already begun.
- Detects the case where `Round_End` appears before the first `Round_Start` in a newly-created log and synthesizes Round 1 so its kills, damage, assists, bomb events, winner, ADR and KAST are retained.
- Ignores the cleanup `Round_Start` that Source may emit immediately after `Game Over`, preventing a phantom extra live round.
- Normal logs that contain a regular `Round_Start` before the first `Round_End` keep the existing behavior.
