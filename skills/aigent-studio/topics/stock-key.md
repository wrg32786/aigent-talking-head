# Stock footage key (Pexels)

Read this when you set Studio up after install, or when a stock search has no Pexels or Pixabay key.

After Studio is installed and open, walk a new user through a free Pexels key before you search for stock footage. This is the same step as docs/install.md step 10. Call `setup_status` or `broll_providers` first. If Pexels or Pixabay already shows as set, skip this. Never read `jobs/.studio/keys.json`. Never print a key, and never ask them to paste one in chat.

**Say to the person:** Studio can find sharp stock clips if you add a free Pexels key. Without it, it can only use lower-quality public-domain videos, often 720p.

1. Ask them to open https://www.pexels.com/api/, get a free key, and paste it in Studio under More, Connectors, on the Pexels entry, then press Connect.
2. Ask them to press **Save** and **Test key**.
3. When they say they are done, call `broll_providers` again. If it is set, tell them Studio can search Pexels now. If not, walk them through Settings again.
4. Mention Pixabay only as optional, on the same Settings page.

If `get_broll_research` or `search_free_library` returns a `warning` because no stock key is set, tell them that warning in plain words and offer this same walkthrough. Do not quietly settle for public-domain 720p clips (park-service films and the like).
