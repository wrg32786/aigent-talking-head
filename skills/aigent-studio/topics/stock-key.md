# Stock footage key (Pexels)

Read this when you set Studio up after install, or when a stock search has no Pexels or Pixabay key.

After Studio is installed and open, walk a new user through a free Pexels key before you search for stock footage. This is the same step as docs/install.md step 10. Call `setup_status` or `broll_providers` first. If Pexels or Pixabay already shows as set, skip this. Never read `jobs/.studio/keys.json`. Never print a key, and never ask them to paste one in chat.

**Say to the person:** Studio can find sharp stock clips if you add a free Pexels key. Without it, it can only use lower-quality public-domain videos, often 720p.

1. Ask them to open https://www.pexels.com/api/ and get a free key.
2. Ask them to press **Connectors** at the top of the Studio chat page, paste the key on the Pexels entry, press **Connect**, then **Test**.
3. When they say they are done, call `broll_providers` again. If it is set, tell them Studio can search Pexels now. If not, walk them through Connectors again.
4. Mention Pixabay only as optional, in the same Connectors list.

If `get_broll_research` or `search_free_library` returns a `warning` because no stock key is set, tell them that warning in plain words and offer this same walkthrough. Do not quietly settle for public-domain 720p clips (park-service films and the like).
