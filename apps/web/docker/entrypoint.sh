#!/bin/sh
set -e

# Backward compatibility: Map old environment variable names to new ones
if [ -n "${AF_BASE_URL}" ] && [ -z "${APPFLOWY_BASE_URL}" ]; then
  echo "⚠️  WARNING: AF_BASE_URL is deprecated. Please use APPFLOWY_BASE_URL instead."
  APPFLOWY_BASE_URL="${AF_BASE_URL}"
fi

if [ -n "${AF_GOTRUE_URL}" ] && [ -z "${APPFLOWY_GOTRUE_BASE_URL}" ]; then
  echo "⚠️  WARNING: AF_GOTRUE_URL is deprecated. Please use APPFLOWY_GOTRUE_BASE_URL instead."
  APPFLOWY_GOTRUE_BASE_URL="${AF_GOTRUE_URL}"
fi

# Support both AF_WS_V2_URL and AF_WS_URL for backward compatibility
if [ -n "${AF_WS_V2_URL}" ] && [ -z "${APPFLOWY_WS_BASE_URL}" ]; then
  echo "⚠️  WARNING: AF_WS_V2_URL is deprecated. Please use APPFLOWY_WS_BASE_URL instead."
  APPFLOWY_WS_BASE_URL="${AF_WS_V2_URL}"
elif [ -n "${AF_WS_URL}" ] && [ -z "${APPFLOWY_WS_BASE_URL}" ]; then
  echo "⚠️  WARNING: AF_WS_URL is deprecated. Please use APPFLOWY_WS_BASE_URL instead."
  APPFLOWY_WS_BASE_URL="${AF_WS_URL}"
fi

# Check required environment variables (after mapping)
if [ -z "${APPFLOWY_BASE_URL}" ]; then
  echo "ERROR: APPFLOWY_BASE_URL environment variable is required but not set"
  echo "Please set APPFLOWY_BASE_URL to your AppFlowy backend URL (e.g., https://your-backend.example.com)"
  echo "Note: You can also use the deprecated AF_BASE_URL for backward compatibility"
  exit 1
fi

if [ -z "${APPFLOWY_GOTRUE_BASE_URL}" ]; then
  echo "ERROR: APPFLOWY_GOTRUE_BASE_URL environment variable is required but not set"
  echo "Please set APPFLOWY_GOTRUE_BASE_URL to your GoTrue authentication service URL (e.g., https://your-backend.example.com/gotrue)"
  echo "Note: You can also use the deprecated AF_GOTRUE_URL for backward compatibility"
  exit 1
fi

if [ -z "${APPFLOWY_WS_BASE_URL}" ]; then
  echo "ERROR: APPFLOWY_WS_BASE_URL environment variable is required but not set"
  echo "Please set APPFLOWY_WS_BASE_URL to your WebSocket URL (e.g., wss://your-backend.example.com/ws/v2)"
  echo "Note: You can also use the deprecated AF_WS_V2_URL or AF_WS_URL for backward compatibility"
  exit 1
fi

# Show deprecation summary if any old variables were used
if [ -n "${AF_BASE_URL}" ] || [ -n "${AF_GOTRUE_URL}" ] || [ -n "${AF_WS_V2_URL}" ] || [ -n "${AF_WS_URL}" ]; then
  echo ""
  echo "════════════════════════════════════════════════════════════════════"
  echo "⚠️  DEPRECATION NOTICE: Old environment variable names detected!"
  echo "Please update your configuration to use the new names:"
  echo "  AF_BASE_URL      → APPFLOWY_BASE_URL"
  echo "  AF_GOTRUE_URL    → APPFLOWY_GOTRUE_BASE_URL"
  echo "  AF_WS_V2_URL     → APPFLOWY_WS_BASE_URL"
  echo "  AF_WS_URL        → APPFLOWY_WS_BASE_URL"
  echo "════════════════════════════════════════════════════════════════════"
  echo ""
fi

# Create inline config script (always use new names internally). The id lets
# static Nginx deployments safely re-run this entrypoint on container restart.
# APPFLOWY_MCP_BASE_URL is the same-host MCP service origin for self-hosted deployments.
APPFLOWY_LOCAL_ONLY_MODE="${APPFLOWY_LOCAL_ONLY_MODE:-false}"
APPFLOWY_PAGE_EXTRA_UPDATE_MODE="${APPFLOWY_PAGE_EXTRA_UPDATE_MODE:-auto}"
HAMBAFT_CORE_BASE_URL="${HAMBAFT_CORE_BASE_URL:-}"
CONFIG_SCRIPT="<script id=\"appflowy-runtime-config\">window.__APP_CONFIG__={APPFLOWY_BASE_URL:'${APPFLOWY_BASE_URL}',APPFLOWY_GOTRUE_BASE_URL:'${APPFLOWY_GOTRUE_BASE_URL}',APPFLOWY_WS_BASE_URL:'${APPFLOWY_WS_BASE_URL}',HAMBAFT_CORE_BASE_URL:'${HAMBAFT_CORE_BASE_URL}',APPFLOWY_MCP_BASE_URL:'${APPFLOWY_MCP_BASE_URL}',APPFLOWY_LOCAL_ONLY_MODE:'${APPFLOWY_LOCAL_ONLY_MODE}',APPFLOWY_PAGE_EXTRA_UPDATE_MODE:'${APPFLOWY_PAGE_EXTRA_UPDATE_MODE}'};</script>"
# Escape sed replacement metacharacters in URLs (notably '&') so query strings
# are preserved both on first injection and when updating an existing script.
CONFIG_SCRIPT_ESCAPED=$(printf '%s' "${CONFIG_SCRIPT}" | sed 's/[\\&]/\\&/g')
INDEX_FILE="${APPFLOWY_WEB_ROOT:-/usr/share/nginx/html}/index.html"

if [ ! -f "${INDEX_FILE}" ]; then
  echo "ERROR: Web index not found at ${INDEX_FILE}"
  exit 1
fi

if ! grep -q '</head>' "${INDEX_FILE}"; then
  echo "ERROR: Web index has no </head> insertion point"
  exit 1
fi

# Remove the restrictive policy from releases that were started by the earlier
# local-only entrypoint. Local API routing is configured explicitly above; a
# browser-wide policy would also block user-approved providers such as Drive,
# Unsplash, and locally hosted MCP routes.
LOCAL_ONLY_CSP_ID='appflowy-local-only-csp'
if grep -q "id=\"${LOCAL_ONLY_CSP_ID}\"" "${INDEX_FILE}"; then
  sed -i "s|<meta id=\"${LOCAL_ONLY_CSP_ID}\"[^>]*>||g" "${INDEX_FILE}"
fi

# Replace an existing runtime config or inject it once before </head>.
if grep -q 'id="appflowy-runtime-config"' "${INDEX_FILE}"; then
  sed -i "s|<script id=\"appflowy-runtime-config\">.*</script>|${CONFIG_SCRIPT_ESCAPED}|g" "${INDEX_FILE}"
else
  sed -i "s|</head>|${CONFIG_SCRIPT_ESCAPED}</head>|g" "${INDEX_FILE}"
fi

echo "Runtime configuration injected:"
echo "  APPFLOWY_BASE_URL: ${APPFLOWY_BASE_URL}"
echo "  APPFLOWY_GOTRUE_BASE_URL: ${APPFLOWY_GOTRUE_BASE_URL}"
echo "  APPFLOWY_WS_BASE_URL: ${APPFLOWY_WS_BASE_URL}"
echo "  APPFLOWY_MCP_BASE_URL: ${APPFLOWY_MCP_BASE_URL:-(not set, discovered from AppFlowy Cloud server-info)}"

# Start nginx
exec nginx -g 'daemon off;'
