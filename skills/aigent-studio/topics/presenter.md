# Turn a script into a presenter edit

Read this when someone wants to edit an existing presenter clip or turn a script into a video with their own approved avatar. Handle the handoff through their connected provider so they can stay in Studio. A finished camera recording works too.

## Get the right take

1. Check for a finished take first. If the person named an existing clip, confirm its title, duration and script. Reuse the matching clip so nobody pays for it twice.
2. For a fresh take, use the agent’s connected avatar provider, such as HeyGen Computer. The Studio key check alone does not sign that agent in. With HeyGen, read the chosen look and the voice used on the last approved video. The default voice for a look can differ from the voice in a finished video. Match both explicitly. If the intended presenter is unclear, ask one short question.
3. Preserve the approved words. Match the target frame. Unless requested otherwise, get a clean MP4 with the voice, leaving captions, music and B-roll for Studio. Confirm the estimated credit cost with the person before paid generation. Save the returned video ID and check that same job until it finishes. After a timeout, look it up before considering a retry.
4. Retrieve the completed MP4 through the connected provider to a fresh local file. Keep any temporary signed link out of notes and chat. If the provider is unavailable, offer the person a direct alternative. They can drop their finished talking-head MP4 into Studio’s footage area.

## Bring it into Studio

1. Check `studio_get_state`. Use the new empty video for this request. If another project is open, preserve it and use `new_video` with a distinct name. Respect any request to pause work.
2. Call `studio_import_presenter` with `job` set to that exact open job and `file` set to the full local MP4 path. This checks the picture and sound before adding one take to the footage. It accepts a single MP4 up to 1 GB. It never signs into a provider, generates a take, posts a video or replaces footage.
3. If the project changed, the destination is occupied or the connection dropped, check the open video and its footage before proceeding. Reuse an already imported take. Leave existing edits intact.
4. Read the transcript and compare it with the approved words. Check the first and last words, repeated lines and timing around the cuts. Keep one continuous voice track. When adding a native opening clip, use its audio once and begin the presenter’s words after it.
5. Plan the edit around what the person says. Show the result they describe at the word that names it, then return to the presenter. For custom motion, follow [animated B-roll](hyperframes.md). Show the combined storyboard, get approval and verify the finished video.
