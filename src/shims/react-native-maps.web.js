// Web stub for react-native-maps.
// Prevents codegenNativeComponent crashes when Metro accidentally evaluates maps on web.

const React = require('react');
const { View, Text } = require('react-native');

function UnsupportedMap() {
  return React.createElement(
    View,
    { style: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 } },
    React.createElement(Text, null, 'Maps are not available on web.')
  );
}

module.exports = UnsupportedMap;
module.exports.default = UnsupportedMap;
module.exports.Marker = View;
module.exports.Callout = View;
module.exports.Polygon = View;
module.exports.Circle = View;
module.exports.Polyline = View;
module.exports.Overlay = View;
module.exports.PROVIDER_GOOGLE = 'google';
module.exports.PROVIDER_DEFAULT = 'default';
