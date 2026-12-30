/**
 * @local/session-panel-align — browser half.
 *
 * A style-only bundle that stretches the docked Session panel down so its
 * bottom edge lines up with the bottom edge of the composer input box. It
 * leaves the overlay and embedded presentations on the host's own rules.
 */
window.__ModuleLoader__.load({
  id: '@local/session-panel-align',
  factory: function () {
    'use strict';

    var PACKAGE_NAME = '@local/session-panel-align';
    var CSS_ID = 'client';

    // Measured in the running UI: the input card's bottom edge sits 32px above
    // the scrollport bottom (dock row + input-bar padding + edge rounding), and
    // the panel starts 12px below the scrollport top. Its height is therefore
    // viewport height minus 44px, and minus any increase in the host's
    // secondary-font delta.
    var CSS = [
      '[data-conversation-content][data-content-phase="active"]:not([data-conversation-variant="embedded"]) aside[data-session-panel="docked"] {',
      '  height: max(160px, calc(var(--dsh-conversation-viewport-height, 100dvh) - 44px - var(--dsh-content-font-delta-secondary, 0px)));',
      '  max-height: none;',
      '}',
      '[data-conversation-content][data-content-phase="active"]:not([data-conversation-variant="embedded"]) [data-chat-aside]:has([data-session-panel="docked"]) {',
      '  z-index: 10;',
      '}'
    ].join('\n');

    function apply(ctx) {
      ctx.effect(function () {
        if (typeof document === 'undefined' || !document.head) return undefined;
        var selector = 'style[data-plugin=' + JSON.stringify(PACKAGE_NAME) + '][data-path=' + JSON.stringify(CSS_ID) + ']';
        var tag = document.querySelector(selector);
        if (!tag) {
          tag = document.createElement('style');
          tag.dataset.plugin = PACKAGE_NAME;
          tag.dataset.path = CSS_ID;
          document.head.appendChild(tag);
        }
        tag.textContent = CSS;
        return function () {
          if (tag && tag.parentNode) tag.parentNode.removeChild(tag);
        };
      }, 'session-panel-align: styles');
    }

    return { apply: apply };
  }
});
