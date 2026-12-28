# What counts as a warning

Abi set these rules in December 2026 while reviewing films where the old and new warnings disagreed. The AI prompt in [`backend/app.py`](../backend/app.py) follows them too.

**Animal harm**
- Count it when an animal is hurt, killed, or mistreated, or when someone threatens or scares it on purpose.
- Count meat or carcasses that are clearly shown.
- Fantasy creatures, talking animals, and people turned into animals count like real animals.
- Robots, toys, and vehicles count if they look and act like animals.
- Accidents and bad weather don't count if the animal isn't hurt.

**Self-harm and suicide**
- Count it when someone chooses to die, even if nobody calls it suicide.
- Dying to save others doesn't count.

**Pregnancy loss**
- Count miscarriage, stillbirth, or any other loss of a pregnancy.
- A mother dying in childbirth and violence toward a pregnant person go under violence and gore. That includes killing a pregnant person, as in "Se7en."
- If the baby dies before the mother, it counts as pregnancy loss, as in "Mad Max: Fury Road."

**All warnings**
- The level depends on how graphic it is and how long it lasts, not on whether it's real or animated.
- If it's still unclear after checking other sources, show a note instead of "None found."

## Not settled yet

These films may need changes, but we haven't confirmed them. Animal harm: Moana, Aladdin, Coraline, Monster House, Superman Returns, The Dark Knight, Space Jam, Space Jam: A New Legacy, Spider-Man: Into the Spider-Verse, E.T. the Extra-Terrestrial, Speak, Black Panther, Psycho, and Knives Out. Violence: Con Air.
