// Smoke-test the MCP tool catalog and real stdio calls in both Studio workflows.
// In: an installed checkout with its shipped recipe and packs.
// Out: a passing check or an error naming the broken tool.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { extract } from './studio/reference.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const KIT = dirname(fileURLToPath(import.meta.url)), node = process.execPath;
const fail = message => { throw new Error(message); };
const work = mkdtempSync(join(tmpdir(), 'smoke-mcp-'));

async function check(mode) {
  const cl = new Client({ name: 'smoke', version: '1' });
  const studioDir = join(work, mode); mkdirSync(studioDir, { recursive: true });
  await cl.connect(new StdioClientTransport({ command: node, args: [join(KIT, 'mcp.mjs')], cwd: dirname(KIT), stderr: 'ignore', env: { ...process.env, STUDIO_DIR: studioDir, STUDIO_MODE: mode, STUDIO_PORT: '9' } }));
  try {
    const names = (await cl.listTools()).tools.map(t => t.name);
    const expected = `
      menu list_effects list_packs get_pack draft explain set_locks plan validate render verify
      studio_get_state studio_set_selections studio_run get_edit studio_start studio_wait_for_message
      studio_get_pending studio_reply studio_make_scene clear_reference save_look run_wizard
      studio_add_reference_url studio_get_reference_teardown set_reference_titles studio_reference_frames
      studio_reference_timeline studio_reference_hints studio_reference_transitions studio_match_font
      studio_use_reference get_word_edits set_word_edits get_storyboard_previews studio_effect_catalog
      studio_save_effect_inventory studio_get_effect_inventory studio_settings get_video_plan set_video_plan
      get_storyboard get_card_edits set_card_edits get_task_log get_transcript correct_transcript
      set_transcript approve_transcript reset_transcript list_spoken_effects get_spoken_words
      get_spoken_effects set_spoken_effects list_templates save_template use_template plan_checkpoints
      check_frames report_plan_check studio_takes list_teardown_bank get_teardown_bank relisten_teardown
      save_teardown_breakdown studio_memory_index studio_memory_get studio_memory_lesson
      studio_save_to_library studio_use_library_item studio_create_style studio_build_tasks studio_save_style
      studio_use_style studio_job_notes studio_color_pick studio_plan_video approve_storyboard storyboard_signoff_card approve_storyboard_signed studio_watch
      studio_judge studio_review_draft studio_render_frames studio_review_render studio_judge_render studio_versions
      studio_my_connectors studio_run_report find_reference_recipes studio_eye_check studio_names set_grade web_search fetch_image
      capture_page fetch_screenshots fetch_clip compare_scene motion_library motion_new_track motion_get_track
      build_scene remove_scene preview_scene render_motion motion_status build_3d build_mf_scene
      use_motion_in_video fetch_logo find_icon make_icon hyperframes_guide hyperframes_compose hyperframes_check hyperframes_render hyperframes_add hyperframes_cut hyperframes_cutout hyperframes_read send_to_review match_mascot list_scripts get_script load_teleprompter write_script
      set_output get_cuts set_cuts render_cuts find_highlights get_highlights score_highlights pick_highlights
      get_lines set_bites render_bites list_broll replace_broll_file add_broll suggest_broll
      get_broll_research search_free_library use_found_asset fill_slot clear_broll pick_broll add_spot
      page_region add_testimonial get_pieces set_combo choose_combo list_outputs add_to_vault capture_link
      search_vault set_broll_brief broll_providers buffer_channels buffer_post_reel get_publish_kit
      set_post_copy make_publish_kit reopen_reel list_videos new_video open_video cut_range find_noises
      setup_status get_animation_cues place_animated_broll studio_import_presenter
      studio_head_region studio_skill_index studio_read_skill studio_effect_index studio_get_effect
    `.trim().split(/\s+/);
    if (mode === 'gated') expected.push('studio_effect_pick', 'waive_flag');
    const missing = expected.filter(n => !names.includes(n)), extra = names.filter(n => !expected.includes(n));
    if (missing.length || extra.length || names.length !== expected.length) {
      fail(`MCP tools: missing [${missing}], unexpected [${extra}], received ${names.length} of ${expected.length}`);
    }
    const lp = await cl.callTool({ name: 'list_packs', arguments: {} });
    if (lp.isError || !lp.structuredContent || !lp.structuredContent.packs.some(p => p.name === 'magazine')) fail('MCP list_packs: ' + JSON.stringify(lp).slice(0, 300));
    const gp = await cl.callTool({ name: 'get_pack', arguments: { pack: 'cinematic' } });
    if (gp.isError || !gp.structuredContent.locks.transitions) fail('MCP get_pack: ' + JSON.stringify(gp).slice(0, 300));
    const le = await cl.callTool({ name: 'list_effects', arguments: { kind: 'transitions' } });
    if (le.isError || !le.structuredContent || le.structuredContent.sections[0].items.length < 50) fail('MCP list_effects: ' + JSON.stringify(le).slice(0, 300));
    const v = await cl.callTool({ name: 'validate', arguments: { recipe: 'examples/recipes/cinematic.Reel.md' } });
    if (v.isError || !/REELMD PASS/.test(v.content[0].text)) fail('MCP validate: ' + JSON.stringify(v));
    // Studio tools share the page's session file
    const ss = await cl.callTool({ name: 'studio_set_selections', arguments: { pack: 'cinematic', picks: { 'transition:dissolve': 'allow', 'graphic:checklist': 'deny' }, reply: 'Went calmer.' } });
    if (ss.isError) fail('MCP studio_set_selections: ' + JSON.stringify(ss).slice(0, 300));
    const sg = await cl.callTool({ name: 'studio_get_state', arguments: { catalog: true } });
    const st = sg.structuredContent;
    if (sg.isError || st.state.pack !== 'cinematic' || !st.compose.lockString.includes('transitions=dissolve') || !st.catalog.selectable.includes('effect:slow-push') || st.state.chat[0].text !== 'Went calmer.') fail('MCP studio_get_state: ' + JSON.stringify(sg).slice(0, 400));
    if (JSON.parse(readFileSync(join(studioDir, 'state.json'), 'utf8')).pack !== 'cinematic') fail('studio state file not shared');
    if (mode === 'ai-first') {
      // A completed teardown is available to the connected editor.
      const file = join(studioDir, 'state.json');
      const session = JSON.parse(readFileSync(file));
      const extracted = extract(join(KIT, '../examples/recipes/cinematic.Reel.md'));
      Object.assign(session.reference, {status:'ready', extracted});
      writeFileSync(file, JSON.stringify(session));
      const select = async args => {
        const r = await cl.callTool({name:'studio_set_selections',arguments:args});
        assert.ok(!r.isError, r.content[0].text);
        return JSON.parse(readFileSync(file));
      };
      const own = await select({pack:'magazine',reference:{mode:'recreate'}});
      assert.equal(own.pack,'magazine');
      assert.equal(own.reference.auto,undefined);
      const borrowed = await select({useReferenceLook:true});
      assert.equal(borrowed.pack,'cinematic');
      assert.deepEqual(borrowed.picks.captionStyle.allow,[extracted.captionStyle]);
      const explicit = await select({boost:'on',picks:{'transition:dissolve':'allow'}});
      assert.equal(explicit.boost,'on');
      assert.ok(explicit.picks.transition.allow.includes('dissolve'));
    }
    const sb = await cl.callTool({ name: 'studio_set_selections', arguments: { picks: { 'transition:teleport': 'allow' } } });
    if (!sb.isError) fail('MCP studio_set_selections took a name the engine does not have');
    const bad = await cl.callTool({ name: 'render', arguments: { look: 'nope' } });
    if (!bad.isError) fail('MCP render should refuse a value the contract does not list');
  } finally { await cl.close(); }
}

try {
  for (const mode of ['ai-first', 'gated']) await check(mode);
  console.log('MCP SMOKE PASS');
} finally {
  rmSync(work, {recursive: true, force: true});
}
