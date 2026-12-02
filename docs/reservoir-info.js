// Reference capacities, verified 2 December 2026. 1 ML = 1 million litres.
// These are published overall/maximum capacities, not inferred live storage volumes.
const SW_CAPACITY_SOURCE = 'https://www.southernwater.co.uk/media/h4jbrnss/srn-2023-24-methodology-statement.pdf#page=17';
const RESERVOIR_INFO = {
  arlington: {capacity:3500, lat:50.8465, lon:0.1814, source:'https://www.southeastwater.co.uk/about/updates/blog/a-look-into-south-east-water-s-arlington-reservoir/', locationSource:'https://www.southeastwater.co.uk/about/reservoirs/arlington-reservoir/'},
  ardingly: {capacity:4773, lat:51.049, lon:-0.105, source:'https://www.southeastwater.co.uk/about/reservoirs/ardingly-reservoir/', locationSource:'https://en.wikipedia.org/wiki/Ardingly_Reservoir'},
  bewl: {capacity:31000, lat:51.0738333, lon:0.3932777, source:SW_CAPACITY_SOURCE},
  darwell: {capacity:4730, lat:50.9642222, lon:0.438, source:SW_CAPACITY_SOURCE},
  powdermill: {capacity:1060, lat:50.9485555, lon:0.5606666, source:SW_CAPACITY_SOURCE},
  weirwood: {capacity:5600, lat:51.0946666, lon:-0.0106111, source:SW_CAPACITY_SOURCE}
};
