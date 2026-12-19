/**
 * Host half of dsh-agent-team-toggle — intentionally empty.
 *
 * The whole feature lives in the browser: a composer pill that mirrors the
 * native "智能体团队协作" switch through `remote.agentTeams.setEnabled(...)`.
 * The host entry exists so the bundle row has a plugin to load; it registers no
 * tools, no commands, no routes and keeps no state.
 */

export function apply() {}
