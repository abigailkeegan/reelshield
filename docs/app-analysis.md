# ReelShield user testing and results

*CS668 Analytics Capstone · Pace University · Spring 2026*
*Team: Abi Keegan, Janvi Rautela, Nobukhosi Sibanda*

## 1. Overview

Three people tested ReelShield in one round, and we changed the app based on what they told us. This page covers that round and how the models performed.

## 2. Methodology

One of us sat beside each participant for guidance, asked them to think aloud, and interviewed them afterwards. Because we were there to help, the results may look better than they would for someone using the app alone.

### 2.1 Tasks

- Register for an account
- Search for any movie and review its content warnings
- Use the chat interface to ask a specific question about that film
- Toggle spoiler mode on and off and observe the change in warnings and chat answers
- Add the movie to your watchlist
- Use the recommendation engine to find another film avoiding a specific warning category
- Use the Group Watch Finder to find a film safe for two people with different sensitivities
- Leave a star rating and written review

## 3. Participants

| Participant | Profile | Tech Comfort | Primary Need |
|---|---|---|---|
| "Jenna" | 28, has triggering subjects she would like to avoid in movies | High | Avoid self-harm, suicide and gore |
| "David" | 61, uncle of an adult nephew with photosensitive epilepsy | Medium | Check flashing lights before recommending |
| "Andy" | 29, movie lover, no triggers or health concerns | High | Explore features, test recommendations |

## 4. Results Per Participant

### 4.1 Jenna

**Tasks Completed**

- Made account with username and password
- Searched for Avatar Fire and Ash (2025), which loaded in under 2 seconds (was not in database)
- Found self-harm and suicide warnings were absent, and that gore is minimal
- Kept spoiler mode off and asked about character death in the chat
- Toggled spoiler mode on and noted the warnings became more specific
- Added film to watchlist successfully
- Used recommendations to find a film avoiding self-harm
- Gave Avatar Fire and Ash (2025) 5 stars with a written review

**Observations**

- Initially did not notice the spoiler toggle as it blended into the content warning module
- Found the chat response time to be a little slow

**Post-Test Scores**

| Metric | Score (1-5) | Comment |
|---|---|---|
| Ease of use | 4 | Spoiler toggle hard to find initially |
| Usefulness | 5 | "This will be so helpful for a lot of people" |
| Trustworthiness | 3 | Does not always trust AI |
| Would use instead of searching online | Yes | Saved time and avoided spoilers |

### 4.2 David

**Tasks Completed**

- Registered an account
- Searched Get Out (2017) which loaded from cache instantly
- Immediately located the Flashing Lights banner at the top of warnings
- Asked chat "can I recommend this to a family member with photosensitive epilepsy?"
- Checked IMDb and Rotten Tomatoes scores in the reviews section
- Used Group Watch Finder, added his wife who is sensitive to animal abuse
- Group Watch returned 2 results
- Gave Get Out (2017) 3 stars with a written review

**Observations**

- Very positive reaction to flashing lights being shown at the top of the page
- Noticed that he was able to make a very simple password, recommended adding password requirements for security
- Found the instructions in Group Watch Finder helpful

**Post-Test Scores**

| Metric | Score (1-5) | Comment |
|---|---|---|
| Ease of use | 5 | |
| Usefulness | 5 | "This is really cool for people with epilepsy or other things they want to avoid." |
| Trustworthiness | 3 | Wanted to know more about how AI makes decisions |
| Would use instead of searching online | Yes | Much faster and likes options for including spoilers |

### 4.3 Andy

**Tasks Completed**

- Registered and logged in without difficulty
- Searched Parasite (2019), first load took under 2 seconds (fresh Gemini call)
- Browsed all 9 warning categories and read the notes
- Used recommendation engine to find similar films without sexual content
- Opened the AI prompt but did not edit it
- Explored the external reviews section and appreciated seeing IMDb, RT, and Metacritic together
- Left a review and rated the film 4 stars

**Observations**

- Found the editable prompt feature "unexpected and impressive"
- Accidentally clicked on a "How are you feeling? (optional)" mood and was unable to de-select it

**Post-Test Scores**

| Metric | Score (1-5) | Comment |
|---|---|---|
| Ease of use | 3 | Unable to deselect mood |
| Usefulness | 3 | Recommendations could be more diverse, add more to the cache |
| Trustworthiness | 5 | Liked being able to edit the prompt |
| Would use instead of searching online | Yes | "it's a fun idea" |

## 5. Results

| | Jenna | David | Andy |
|---|---:|---:|---:|
| Ease of use | 4 | 5 | 3 |
| Usefulness | 5 | 5 | 3 |
| Trustworthiness | 3 | 3 | 5 |

All three said they would use ReelShield instead of searching online. Trust was mixed: Jenna doesn't always trust AI, and David wanted to know how it makes decisions.

Our notes don't list all eight tasks for each person, so we don't report a completion rate.

| Measure | Result |
|---|---|
| Film already saved | Under 1 second |
| Film not saved yet | Noted as under 2 seconds, but not formally timed. This needs to be measured again. |
| Chat reply | 6 to 10 seconds |
| Memory, light use | About 145 MiB |
| Memory, during a Gemini call | About 165 MiB |

## 6. What we changed

| Problem | Change | Commit |
|---|---|---|
| Spoiler toggle was hard to find | Gave it its own control | e98858b |
| Weak passwords were allowed | Required 8 characters and switched to pbkdf2 hashing | 2c0d4a9 |
| A mood couldn't be deselected | Added deselecting | e98858b |
| Too few saved films | Added seed scripts and rechecked low-confidence films | 0564b2e, 3c01436 |
| Recommendations weren't diverse enough | Ranked by MiniLM similarity and added films from the same K-Means cluster | 14b784d, e56b79e |
| Horror films appeared for "comfort" moods | Lowered the score of films that match tones to avoid | b08f2af |
| Participants asked how the AI decides | Added similar-warning films and a badge for rating disagreements | 7101bda, cc9c408, 651bb14 |

We also tried a genre classifier, but removed it because it performed poorly (macro F1 0.45, `dc8db96`).

In December 2026 we also removed the flashing lights category, even though participants liked it. We had no data to check those warnings against, and a wrong one could cause a seizure. The page now links to [Does the Dog Die](https://www.doesthedogdie.com/) for that instead.

We haven't run a second round, so we don't know how much these changes helped.

## 7. Model results

We rebuilt both models in December 2026, after rechecking the saved warnings (section 8) and removing flashing lights.

| | Old warnings | New warnings |
|---|---:|---:|
| Age bucket accuracy, 5-fold test repeated 10 times | 75.8% | 81.2% |
| Accuracy if you always guess "adult" | 44.1% | 44.3% |
| K-Means silhouette score | 0.218 | 0.207 |

The new warnings make the age bucket easier to predict. The film groups overlap a little more than before. Each group is now named after the warnings it has more of than the others: milder content overall (two groups, 126 and 115 films), self-harm or suicide and horror (69), strong language and violence (64), and animal harm and horror (42). Two films have no group because Gemini's average confidence was too low.

The rest of this section is from the original project. Those numbers come from [`compute_ml_metrics.py`](../data-engineering/compute_ml_metrics.py), run on the live database before the [data audit](../data-engineering/data-quality-audit.md), when it had 421 films.

### Low-confidence films

Gemini had returned a default answer, all zeros at 0.3 confidence, for 174 films. After we asked again, 11 were still below the 0.4 confidence cutoff. This shows that Gemini gave an answer, not that the answer was right.

### Age bucket classifier

We trained on 80% of 360 films with a US rating and tested on the other 72.

| Measure | Result |
|---|---:|
| Accuracy | 72.2% |
| Accuracy if you always guess "adult" | 43.1% |
| Family F1 | 0.791 |
| Teen F1 | 0.514 |
| Adult F1 | 0.788 |

| Actual | Predicted family | Predicted teen | Predicted adult |
|---|---:|---:|---:|
| Family | 17 | 1 | 2 |
| Teen | 5 | 9 | 7 |
| Adult | 1 | 4 | 26 |

Teen films were the hardest, with 12 of 21 put in the wrong bucket. The disagreement badge appeared for 2 of the 72 test films. We haven't checked by hand whether those badges were right.

### K-Means groups

| Group | Films | Average distance from center |
|---|---:|---:|
| Family-safe / low-content | 116 | 0.95 |
| Moderate action & intensity | 113 | 1.49 |
| Heavy mature content | 39 | 2.16 |
| Intense action & horror | 79 | 1.62 |
| Adult drama | 63 | 1.67 |

The silhouette score was 0.262, which means the groups overlap. They are useful for finding films with similar warnings, but they aren't sharply separate types.

### Similar films

For 50 films, ranking by MiniLM similarity raised the average similarity of the top five from 0.302 to 0.524. That is expected, because the same score did the ranking and the measuring. We'd need people to compare the two lists to know whether the recommendations are better.

## 8. Content Gemini missed

### First check: 45 films

In December 2026 we compared the saved warnings with Wikipedia plots for 45 films, picked at random across age ratings. Claude, an AI model, labeled what each plot says happens before the labels were compared with Gemini's ratings. Nobody watched the films or checked the labels by hand. In 35 of the films, the plot described at least one of the six kinds of content we looked for.

| Warning | In the plot | Gemini said none |
|---|---:|---:|
| Pregnancy loss | 3 | 3 |
| Self-harm or suicide | 10 | 6 |
| Alcohol or drugs | 14 | 1 |
| Violence | 29 | 0 |
| Sexual content | 7 | 0 |
| Animal harm | 5 | 0 |
| **Total** | **68** | **10** |

Gemini was 100% confident on all 10 misses, so its confidence score did not help find them.

- The sample is small, especially for pregnancy loss.
- Some misses are backstory or a threat, not something shown on screen. Suicide includes attempts, threats, and serious thoughts, but not self-sacrifice or staged suicides.
- Plots leave things out, so this measures content Gemini missed, not overall accuracy.
- We left out language, horror, and flashing lights because plots rarely describe them.

Every label is in [`wikipedia-check.csv`](../data-engineering/wikipedia-check.csv).

### Second check: all 418 films

We moved from Gemini 2.5 Flash, which Google retired, to Gemini 3.5 Flash-Lite. It now gets the film's Wikipedia plot and is told to count backstory, threats, and attempts. We rechecked every saved film. We found no Wikipedia plot for 15 of them.

We adjusted the prompt using some of the first 45 films, so we tested it on the others. Claude labeled their plots for suicide and pregnancy loss before seeing the new ratings, and left out unclear cases.

| Warning | In the plot | Old version said none | New version said none |
|---|---:|---:|---:|
| Self-harm or suicide | 39 | 21 | 0 |
| Pregnancy loss | 3 | 2 | 0 |

In the first 45 films, the new version caught all 68 items, including the 10 missed before.

What this doesn't show:

- Gemini read the same plots we used for the labels. The test shows that it uses the plot, not that it is right about everything in the film.
- The model and the plots changed together, so we can't say which one helped more.
- Pregnancy loss still has only 3 films.
- Nobody checked the labels by hand.
- "Talk to Me" is one of the 39, but the recheck found no plot for it. Gemini caught that one without help.

The number of films with each warning, straight from the new version:

| Warning | Old | New | Added | Removed |
|---|---:|---:|---:|---:|
| Violence | 361 | 394 | 34 | 1 |
| Self-harm or suicide | 46 | 108 | 71 | 9 |
| Pregnancy loss | 15 | 17 | 14 | 12 |
| Sexual content | 197 | 252 | 75 | 20 |
| Animal harm | 85 | 96 | 42 | 31 |
| Alcohol or drugs | 317 | 328 | 35 | 24 |
| Strong language | 348 | 363 | 25 | 10 |
| Horror | 303 | 296 | 24 | 31 |

Some of the added warnings are a stretch. For example, "Parasite" got a mild animal warning with a note that no animals are harmed.

**What we kept and removed:** The new version dropped 52 old warnings for suicide, pregnancy loss, or animal harm. We kept 31 of them, and Abi reviewed each one. She kept 21, like the one for the family dog in "Signs," and removed 9. The one for pregnancy loss in "Schindler's List" is now a note about violence toward a pregnant person. It isn't counted as a warning, but the film is still left out when someone avoids pregnancy loss. Later rechecks won't replace these 31. We removed the other 21 because the old note didn't describe that content, like the one for the tractors in "Cars." We also removed 27 of the new version's added warnings that looked like a stretch. Claude picked those 48 by reading Gemini's notes, and Abi approved removing them without checking each film. All 79 are in [`films-to-check.csv`](../data-engineering/films-to-check.csv). We didn't review the other categories this way.

**Rules for what counts:** On December 28, Abi set [rules](warning-rules.md) for the gray areas, like talking animals and characters who choose to die. Claude suggested changes that fit them, using plot summaries, reviews, and the app's own notes, and Abi approved the list without watching each film:

- 19 of the removed warnings went back, including the one for the tractors in "Cars."
- 17 films got new animal harm warnings. The app had missed real animals being killed in "It" and "Patton," and Mufasa's death in "The Lion King."
- 9 films show a note under pregnancy loss because a pregnant person is attacked or dies, including in childbirth. The note isn't a warning, but those films are still left out when someone avoids pregnancy loss. "Mad Max: Fury Road" kept its warning because the baby dies first.

The saved films now have 105 self-harm or suicide warnings, 11 for pregnancy loss, and 132 for animal harm. The AI prompt has the new rules, but we haven't tested it with them, and it can't add the pregnancy notes yet.

The labels and ratings for the second check are in [`recheck-results.csv`](../data-engineering/recheck-results.csv).

## 9. What still needs testing

- The AI prompt with the new rules for what counts.
- How often the new version warns about something that isn't in the film.
- Overall accuracy, using reports from people who have seen the films.
- Load time for films that aren't saved yet.
- A second round of user testing, with more people and without our help.
- Whether the rating badges and recommendations are useful to people.
