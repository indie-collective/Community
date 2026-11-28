// Mostly taken from `pigeon-cluster` but some changes needed to make it work

import memoize from 'memoize-one';
import TileMap from './TileMap';
import React, { Component } from 'react';
import Supercluster from 'supercluster';

import ClusterMarker from './ClusterMarker';

// Markers are the children with an `anchor`; the rest (ZoomControl…) are map controls,
// passed through as they are (#407).
const isMarker = (child) => Array.isArray(child.props?.anchor);

// The index only changes with the markers' keys and places, not their props (#407):
// the children are a new array on every render, so comparing them made the memo miss
// and reloaded every point on each pan, zoom or highlight.
const samePlaces = ([markers], [previous]) =>
  markers.length === previous.length &&
  markers.every(
    ({ key, props: { anchor } }, i) =>
      key === previous[i].key &&
      anchor[0] === previous[i].props.anchor[0] &&
      anchor[1] === previous[i].props.anchor[1]
  );

export default class ClusterMap extends Component {
  buildIndex = memoize((markers) => {
    const index = new Supercluster({
      radius: this.props.clusterMarkerRadius || 40,
      maxZoom: this.props.maxZoom || 16,
    });
    index.load(
      markers.map(({ key, props: { anchor } }) => ({
        type: 'Feature',
        id: key,
        properties: {},
        // pigeon maps is [lat, lng] but supercluster needs [lng, lat]
        geometry: { type: 'Point', coordinates: [anchor[1], anchor[0]] },
      }))
    );
    return index;
  }, samePlaces);

  render() {
    const { bounds, zoom, children, ...props } = this.props;
    const { ne, sw } = bounds || { ne: [0, 0], sw: [0, 0] };
    const [southLat, westLng, northLat, eastLng] = [sw[0], sw[1], ne[0], ne[1]];

    const elements = React.Children.toArray(children);
    const markers = elements.filter(isMarker);
    const index = this.buildIndex(markers);
    // The current elements, so markers show their latest props (highlighted…).
    const byKey = new Map(markers.map((marker) => [marker.key, marker]));

    const markersAndClusters =
      index &&
      index.getClusters(
        [westLng, southLat, eastLng, northLat],
        Math.floor(zoom)
      );

    const displayElements = (markersAndClusters || []).map(
      (markerOrCluster) => {
        const isCluster =
          markerOrCluster &&
          markerOrCluster.properties &&
          markerOrCluster.properties.cluster;

        if (isCluster) {
          const clusterElementKey =
            markerOrCluster.geometry.coordinates.toString();

          return (
            <ClusterMarker
              key={clusterElementKey}
              count={markerOrCluster.properties.point_count}
              pixelOffset={[0, 0]}
              // supercluster is [lng, lat] but pigeon-maps needs [lat, lng]
              anchor={[
                markerOrCluster.geometry.coordinates[1],
                markerOrCluster.geometry.coordinates[0],
              ]}
            />
          );
        }

        return byKey.get(markerOrCluster.id);
      }
    );

    return (
      <TileMap zoom={zoom} {...props}>
        {elements.filter((child) => !isMarker(child))}
        {displayElements}
      </TileMap>
    );
  }
}
