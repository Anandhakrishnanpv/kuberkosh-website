// KuberKosh catalogue. Text comes from the company profile PDF and the existing website catalogue.
// Adding a product: add an entry here and an image at src/img/products/<slug>.webp, then run `npm run build`.

// Groups shown in the main menu. A group with one category links straight to that category.
export const groups = [
  { slug: "industrial", name: "Industrial" },
  { slug: "agriculture", name: "Agriculture" },
  { slug: "borewell", name: "Borewell" },
];

export const categories = [
  {
    group: "industrial", slug: "motors-gearboxes", name: "Motors & Gearboxes", icon: "motor", image: "industrial-motor-gearbox",
    intro: "Robust torque, energy-efficient operation and durability for pumps, fans, compressors, conveyors, cranes and extruders across oil & gas, mining, cement, water treatment, steel and renewable energy.",
    features: ["IE3 / IE4 / IE5 premium efficiency", "Cast-iron and steel frames with smart sensor integration", "Long bearing life and predictive maintenance", "Resistant to dust, heat, vibration and corrosion"],
  },
  {
    group: "industrial", slug: "valves", name: "Valves", icon: "valve", image: "manual-flanged-valve",
    intro: "High-performance flow control for demanding applications in oil & gas, petrochemical, power generation, water treatment and heavy industries.",
    features: ["Premium-grade materials and precision engineering", "Long service life under extreme conditions", "Designed for extreme pressure, temperature and corrosive environments"],
  },
  {
    group: "industrial", slug: "gauges", name: "Gauges", icon: "gauge", image: "analogue-pressure-gauge",
    intro: "Real-time, high-accuracy measurement of pressure, temperature, level and flow for critical processes in oil & gas, petrochemicals, power plants, pharmaceuticals, water treatment and manufacturing.",
    features: ["316L stainless steel diaphragms", "Bourdon tubes and bimetallic coils", "Digital displays with IP67 / IP68 protection"],
  },
  {
    group: "industrial", slug: "switchgear", name: "Switchgear", icon: "panel", image: "modular-switchgear-assembly",
    intro: "Integrated circuit breakers, relays, fuses, busbars and intelligent controls in compact, modular assemblies for MV/LV power distribution, motor control and automation.",
    features: ["Arc-resistant design for hazardous environments", "Smart monitoring and control for digital substations", "Predictive analytics to reduce unplanned downtime"],
  },
  {
    group: "industrial", slug: "fuses", name: "Fuses", icon: "fuse", image: "cylindrical-industrial-fuses",
    intro: "Reliable protection for motors, transformers, panels and power electronics in oil & gas, renewable energy, steel plants, railways and data centres.",
    features: ["Precision engineering with arc-quenching fillers and rugged ceramics", "Rapid response with high breaking capacity", "Designed for high-voltage, high-current and explosive environments"],
  },
  {
    group: "industrial", slug: "relays-circuit-breakers", name: "Relays & Circuit Breakers", short: "Relays & Breakers", icon: "breaker", image: "industrial-circuit-breaker",
    intro: "Circuit control and protection for industrial power systems, with arc flash mitigation and predictive fault detection.",
    features: ["Vacuum and SF6 interrupters", "Digital trip units", "IoT connectivity for extreme environments"],
  },
  {
    group: "industrial", slug: "transformers", name: "Transformers", icon: "transformer", image: "industrial-transformer",
    intro: "Seamless voltage conversion, isolation and distribution for MV/LV/HV applications in power generation, T&D, renewables, oil & gas, steel, data centres and railways.",
    features: ["CRGO and amorphous cores", "ONAN and ONAF cooling", "Smart monitoring", "Built for extreme conditions"],
  },
  {
    group: "industrial", slug: "wires-cables", name: "Wires & Cables", icon: "cable", image: "power-cables",
    intro: "High-performance wires, power cables, control cables and specialty cables, engineered for reliability, safety and efficiency in industrial and commercial applications.",
    features: ["Power, control and instrumentation cables", "Data and network cables for industrial systems", "Single-core, multi-core and shielded constructions"],
  },
  {
    group: "industrial", slug: "pumps-regulators", name: "Pumps & Regulators", icon: "pump", image: "hydro-testing-pump",
    intro: "Test pumps and gas regulators for commissioning, maintenance, cutting, welding and process applications.",
    features: [],
  },
  {
    group: "industrial", slug: "safety-equipment", name: "Safety Equipment", short: "Safety", icon: "shield", image: "high-visibility-safety-vest",
    intro: "Personal protective equipment for crews working on plant floors, construction sites and maintenance shutdowns.",
    features: [],
  },
  // Agriculture (from the Agriculture brochure)
  {
    group: "agriculture", slug: "sprayers-watering", name: "Sprayers & Watering Equipment", short: "Sprayers & Watering", icon: "pump", image: "knapsack-sprayers",
    intro: "Sprayers and watering equipment for healthy crops and hassle-free spraying.",
    features: ["Durable", "Easy to use", "High pressure", "Long life"],
  },
  {
    group: "agriculture", slug: "drip-irrigation", name: "Drip Irrigation", icon: "pump", image: "drip-irrigation-kits",
    intro: "Drip irrigation products that save water, save energy and increase productivity.",
    features: ["Water saving", "Better root growth", "Uniform water supply", "Higher yield"],
  },
  {
    group: "agriculture", slug: "sprinklers", name: "Water Sprinklers & Accessories", short: "Sprinklers", icon: "pump", image: "impact-sprinklers",
    intro: "Water sprinklers and accessories for even coverage, healthy crops and more yield.",
    features: ["Uniform water distribution", "Reduces water wastage", "Suitable for all crops", "Durable and long lasting"],
  },
  {
    group: "agriculture", slug: "mulch-films", name: "Mulch Films", icon: "pump", image: "black-mulch-film",
    intro: "Mulch films and mulch rolls to control weeds, retain moisture and improve soil health.",
    features: ["Reduces weed growth", "Maintains soil moisture", "Improves soil temperature", "Better crop quality"],
  },
  {
    group: "agriculture", slug: "agri-pipes-fittings", name: "Agriculture Pipes & Fittings", short: "Pipes & Fittings", icon: "pump", image: "hdpe-pipes",
    intro: "Agriculture pipes and fittings: strong connections for long-lasting performance.",
    features: ["High strength", "Leak proof", "Weather resistant", "Long life"],
  },
  {
    group: "agriculture", slug: "agri-sensors", name: "Agriculture Sensors & Monitoring", short: "Sensors & Monitoring", icon: "gauge", image: "soil-moisture-sensors",
    intro: "Sensors and monitoring equipment for smart farming, better decisions and higher productivity.",
    features: ["Real-time data", "Better crop management", "Reduce input costs", "Increase productivity"],
  },
  {
    group: "agriculture", slug: "agri-pumps-motors", name: "Agriculture Pumps & Motors", short: "Pumps & Motors", icon: "pump", image: "centrifugal-pumps",
    intro: "Agriculture pumps and motors: reliable power for your fields.",
    features: ["High efficiency", "Low power consumption", "Rugged design", "Suitable for different depths"],
  },
  {
    group: "agriculture", slug: "pest-control", name: "Insect Killers & Pest Control", short: "Pest Control", icon: "shield", image: "electric-insect-killers",
    intro: "Insect killers and pest-control equipment to protect your crops and keep pests away.",
    features: ["Controls insects", "Safe for crops", "Energy efficient", "Easy to install and use"],
  },
  // Borewell (from the Borewell Solutions brochure)
  {
    group: "borewell", slug: "borewell", name: "Borewell Solutions", short: "Borewell", icon: "pump", image: "borewell-submersible-pumps",
    intro: "Borewell submersible pumps, motors, cables, pipes, cameras, water level sensors and drilling equipment.",
    features: ["High performance", "Long life", "Trusted quality"],
  },
];

// `featured: true` shows the product on the home page.
export const products = [
  // Motors & Gearboxes
  { slug: "industrial-motor-gearbox", name: "Industrial Motor & Gearbox Unit", category: "motors-gearboxes", featured: true,
    summary: "Motor and gearbox unit with IE3 / IE4 / IE5 efficiency for pumps, conveyors, cranes and extruders.",
    description: "A motor and gearbox unit delivering robust torque and energy-efficient operation for pumps, fans, compressors, conveyors, cranes and extruders. Share the power rating, ratio, mounting and duty for an accurate quotation." },
  { slug: "industrial-electric-motor", name: "Industrial Electric Motor", category: "motors-gearboxes", options: [["Power", "5 HP, 10 HP, 15 HP"]],
    summary: "Electric motor for industrial duty, offered in 5 HP, 10 HP and 15 HP.",
    description: "An industrial electric motor for pumps, compressors, fans and general machinery. Tell us the voltage, speed, frame and mounting, and we will quote the matching motor with lead time." },
  { slug: "variable-frequency-drive-motor", name: "Variable Frequency Drive Motor", category: "motors-gearboxes", options: [["Voltage", "220 V, 380 V, 440 V"]],
    summary: "Variable-speed motor for energy-efficient operation, offered in 220 V, 380 V and 440 V.",
    description: "A variable-speed motor designed for energy-efficient operation where load and speed vary. Send the required rating, mounting and duty, and we will quote the matching motor." },
  { slug: "high-efficiency-gear-motor", name: "High-Efficiency Gear Motor", category: "motors-gearboxes", options: [["Speed", "1000 RPM, 1500 RPM, 2000 RPM"]],
    summary: "Gear motor for mechanical drive applications, offered at 1000, 1500 and 2000 RPM.",
    description: "A dependable gear motor for mechanical drive applications that need steady torque at controlled speed. Share the torque, mounting and ratio you need, and we will confirm the right configuration." },

  // Valves
  { slug: "pneumatic-actuated-flanged-valve", name: "Pneumatic Actuated Flanged Valve", category: "valves", featured: true,
    summary: "Flanged valve with pneumatic actuator for automated flow control on process lines.",
    description: "A flanged valve with a pneumatic actuator for automated flow control on process lines. Share the size, pressure class, body material and actuation signal for an accurate quotation." },
  { slug: "compact-actuated-valve", name: "Compact Actuated Valve", category: "valves",
    summary: "Compact actuated valve for automation where installation space is limited.",
    description: "A compact actuated valve for automated control where installation space is limited. Share the size, pressure class, end connection and actuation type for an accurate quotation." },
  { slug: "manual-flanged-valve", name: "Handwheel Flanged Valve", category: "valves", featured: true,
    summary: "Handwheel-operated flanged valve for manual isolation on industrial pipelines.",
    description: "A handwheel-operated flanged valve for manual isolation on industrial pipelines. Share the size, pressure class and body material for an accurate quotation." },
  { slug: "valves", name: "Industrial Valve Range", category: "valves",
    summary: "Butterfly, ball, gate, globe, check, plug, solenoid, needle, diaphragm and control valves.",
    description: "A complete valve range for process, utility and water lines: butterfly, ball, gate, wedge gate, globe, angle, check and piston check, plug, pressure relief, solenoid, needle, pinch, diaphragm and flush-bottom valves, plus ball-type control and regulating valves. Available in manual, automatic and actuated versions." },

  // Gauges
  { slug: "analogue-pressure-gauge", name: "Analogue Pressure Gauge", category: "gauges", featured: true,
    summary: "Dial pressure gauge with stainless steel case and threaded process connection.",
    description: "A dial pressure gauge for local pressure indication on process lines and equipment. Tell us the range, dial size, connection and mounting for an accurate quotation." },
  { slug: "digital-pressure-gauge", name: "Digital Pressure Gauge", category: "gauges",
    summary: "Digital pressure gauge with backlit display and threaded process connection.",
    description: "A digital pressure gauge with a backlit display for clear readings in the field. Tell us the range, units, connection and required protection rating for an accurate quotation." },
  { slug: "pressure-transmitter", name: "Pressure Transmitter", category: "gauges",
    summary: "Stainless steel pressure transmitter for process monitoring and control systems.",
    description: "A stainless steel pressure transmitter for feeding process pressure into monitoring and control systems. Tell us the range, output signal and electrical connection for an accurate quotation." },
  { slug: "gauges", name: "Industrial Gauge Range", category: "gauges",
    summary: "Pressure, differential pressure, vacuum, temperature and level gauges.",
    description: "Measurement instruments for plant and process monitoring: pressure, differential pressure, vacuum, temperature and level gauges. Tell us the range, dial size, connection and mounting." },

  // Switchgear
  { slug: "modular-switchgear-assembly", name: "Modular Switchgear Assembly", category: "switchgear", featured: true,
    summary: "Modular MV/LV assemblies for power distribution, motor control and automation.",
    description: "Compact, modular assemblies integrating circuit breakers, relays, fuses, busbars and intelligent controls for MV/LV power distribution, motor control and automation. Send your single-line diagram or panel specification for a quotation." },
  { slug: "molded-case-switchgear", name: "Molded Case Switchgear", category: "switchgear", options: [["Number of poles", "2 poles, 3 poles, 4 poles"]],
    summary: "Molded case switchgear for industrial electrical systems, in 2, 3 and 4 poles.",
    description: "Molded case switchgear for main and feeder protection in industrial electrical systems. Share the current rating, breaking capacity and trip unit, and we will quote the matching device." },
  { slug: "automatic-transfer-switch", name: "Automatic Transfer Switch", category: "switchgear", options: [["Phase", "Single phase, Three phase"]],
    summary: "Automatic changeover between power sources, in single and three phase.",
    description: "An automatic transfer switch that changes the load between mains and standby power without manual intervention. Share the current rating and number of poles, and we will quote the right unit." },

  // Fuses
  { slug: "cylindrical-industrial-fuses", name: "Cylindrical Industrial Fuses", category: "fuses", featured: true,
    summary: "Cylindrical fuses for motors, transformers, panels and power electronics.",
    description: "Cylindrical fuses protecting motors, transformers, panels and power electronics. Share the voltage, current rating, breaking capacity and mounting dimensions for an accurate quotation." },
  { slug: "rectangular-body-fuse", name: "Rectangular Body Fuse", category: "fuses",
    summary: "Rectangular body fuse with bolted terminals for high-current circuits.",
    description: "A rectangular body fuse with bolted terminals for high-current circuits. Share the voltage, current rating, breaking capacity and mounting dimensions for an accurate quotation." },
  { slug: "bolt-mount-industrial-fuses", name: "Bolt-Mount Industrial Fuses", category: "fuses",
    summary: "Bolt-mount fuses with tag terminals for panels and power electronics.",
    description: "Bolt-mount fuses with tag terminals for panels and power electronics. Share the voltage, current rating, breaking capacity and terminal dimensions for an accurate quotation." },

  // Relays & Circuit Breakers
  { slug: "industrial-relays", name: "Industrial Relays", category: "relays-circuit-breakers", featured: true,
    summary: "Relays for industrial circuit control and protection.",
    description: "Industrial relays for circuit control and protection, with arc flash mitigation and predictive fault detection. Share the coil voltage, contact configuration and load for an accurate quotation." },
  { slug: "industrial-circuit-breaker", name: "Industrial Circuit Breaker", category: "relays-circuit-breakers", featured: true,
    summary: "Circuit breakers for instantaneous fault protection and high breaking capacity.",
    description: "Circuit breakers providing instantaneous fault protection with high breaking capacity, including vacuum and SF6 interrupters and digital trip units. Share the current rating, poles and breaking capacity for an accurate quotation." },
  { slug: "low-voltage-circuit-breaker", name: "Low Voltage Circuit Breaker", category: "relays-circuit-breakers", options: [["Current rating", "20 A, 40 A, 60 A"]],
    summary: "Low-voltage breaker for distribution and machine protection, in 20 A, 40 A and 60 A.",
    description: "A low-voltage circuit breaker for protecting distribution boards, panels and machines against overload and short circuit. Specify the poles, breaking capacity and make preference." },

  // Transformers
  { slug: "industrial-transformer", name: "Industrial Transformer", category: "transformers", featured: true,
    summary: "Transformers for MV/LV/HV voltage conversion, isolation and distribution.",
    description: "Transformers for voltage conversion, isolation and distribution in MV/LV/HV applications, built with CRGO or amorphous cores and ONAN or ONAF cooling. Share the kVA rating, voltage ratio and installation conditions for an accurate quotation." },

  // Wires & Cables
  { slug: "power-cables", name: "Power Cables", category: "wires-cables", featured: true, summary: "High current capacity, low loss and robust insulation.",
    description: "Power cables with high current capacity, low loss and robust insulation. Share the core count, conductor size, voltage grade and length for an accurate quotation." },
  { slug: "control-cables", name: "Control Cables", category: "wires-cables", summary: "Reliable signal transmission for automation and control systems.",
    description: "Control cables for reliable signal transmission in automation and control systems. Share the core count, conductor size, screening and length for an accurate quotation." },
  { slug: "instrumentation-cables", name: "Instrumentation Cables", category: "wires-cables", summary: "High accuracy and low interference.",
    description: "Instrumentation cables offering high accuracy and low interference. Share the pair count, screening, armouring and length for an accurate quotation." },
  { slug: "cat6-cables", name: "CAT6 Cables", category: "wires-cables", summary: "High-speed data transmission for industrial networks.",
    description: "CAT6 cables for high-speed data transmission in industrial networks. Share the shielding type, jacket and length for an accurate quotation." },
  { slug: "gpio-cables", name: "GPIO Cables", category: "wires-cables", summary: "Flexible and reliable I/O connectivity for industrial equipment.",
    description: "GPIO cables providing flexible and reliable I/O connectivity for industrial equipment. Share the connector type, pin count and length for an accurate quotation." },
  { slug: "ethernet-cables", name: "Ethernet Cables (Cat 6)", category: "wires-cables", summary: "High-speed, stable and reliable network connectivity.",
    description: "Cat 6 Ethernet cables for high-speed, stable and reliable network connectivity. Share the connector, shielding and length for an accurate quotation." },
  { slug: "single-core-wires", name: "Single-Core Wires", category: "wires-cables", summary: "Flexible electrical power distribution.",
    description: "Single-core wires for flexible electrical power distribution. Share the conductor size, insulation colour and length for an accurate quotation." },
  { slug: "multi-core-cables", name: "Multi-Core Cables", category: "wires-cables", summary: "Versatile, compact and efficient power and control solutions.",
    description: "Multi-core cables offering versatile, compact and efficient power and control solutions. Share the core count, conductor size and length for an accurate quotation." },
  { slug: "shielded-cables", name: "Shielded Cables", category: "wires-cables", summary: "EMI protection and signal integrity.",
    description: "Shielded cables providing EMI protection and signal integrity. Share the core count, screening type and length for an accurate quotation." },

  // Pumps & Regulators
  { slug: "hydro-testing-pump", name: "Hydro Testing Pump", category: "pumps-regulators",
    summary: "Hydrostatic test pumps for pressure-testing pipelines, vessels, valves, boilers and hoses.",
    description: "Hydrostatic test pumps for pressure-testing pipelines, pressure vessels, valves, boilers and hoses during commissioning and maintenance. Share the test pressure and system volume, and we will recommend a suitable pump." },
  { slug: "gas-regulators", name: "Gas Regulators", category: "pumps-regulators",
    summary: "Regulators for oxygen, acetylene, argon, hydrogen and other industrial gases.",
    description: "Gas regulators covering oxygen, acetylene, argon, hydrogen and other industrial gases. Specify the gas, inlet and outlet pressure and connection type, and we will quote the regulator that fits your setup." },

  // Safety Equipment
  { slug: "high-visibility-safety-vest", name: "High-Visibility Safety Vest", category: "safety-equipment", options: [["Colour", "Yellow, Orange"]],
    summary: "Reflective vest for work in low light and hazardous areas, in yellow and orange.",
    description: "A reflective high-visibility vest that keeps workers clearly visible on sites, yards and plant floors. Tell us the sizes needed for your crew, and we will quote with delivery to site." },
  { slug: "ear-protection-headphones", name: "Ear Protection Headphones", category: "safety-equipment", options: [["Noise reduction", "20 dB, 30 dB"]],
    summary: "Hearing protection for loud work areas, with 20 dB and 30 dB noise reduction.",
    description: "Ear protection for high-noise areas such as plant rooms, workshops and construction sites, offered with 20 dB and 30 dB noise reduction." },
  { slug: "industrial-safety-gloves", name: "Industrial Safety Gloves", category: "safety-equipment", options: [["Size", "Small, Medium, Large"]],
    summary: "Durable work gloves for hand protection, in small, medium and large.",
    description: "Durable work gloves that protect hands during handling, maintenance and general industrial work. Share the hazard type (cut, chemical or heat), and we will recommend the right glove." },

  // Agriculture: Sprayers & Watering Equipment
  { slug: "knapsack-sprayers", name: "Knapsack Sprayers", category: "sprayers-watering", featured: true, options: [["Operation", "Manual, Battery operated"]],
    summary: "Knapsack sprayers, manual and battery operated.",
    description: "Knapsack sprayers for crop protection, available in manual and battery-operated versions. Share the operation type, tank capacity and quantity for an accurate quotation." },
  { slug: "hand-pressure-sprayers", name: "Hand & Pressure Sprayers", category: "sprayers-watering",
    summary: "Hand sprayers and pressure sprayers for crops and gardens.",
    description: "Hand sprayers and pressure sprayers for spraying crops, nurseries and gardens. Share the type, capacity and quantity for an accurate quotation." },
  { slug: "power-sprayers", name: "Power Sprayers", category: "sprayers-watering",
    summary: "Power sprayers for spraying larger fields.",
    description: "Power sprayers for spraying larger fields and orchards. Share the type, tank capacity and quantity for an accurate quotation." },
  { slug: "sprayer-spare-parts", name: "Sprayer Spare Parts & Accessories", category: "sprayers-watering",
    summary: "Spare parts and accessories for agriculture sprayers.",
    description: "Spare parts and accessories for agriculture sprayers, including nozzles and fittings. Share the sprayer model and the parts you need for an accurate quotation." },
  { slug: "watering-cans", name: "Watering Cans", category: "sprayers-watering", options: [["Capacity", "5 L, 10 L, 15 L"], ["Material", "Plastic, Metal"]],
    summary: "Watering cans in 5, 10 and 15 L capacity, plastic or metal.",
    description: "Convenient, durable and easy-to-use watering cans in 5 L, 10 L and 15 L capacity, in plastic or metal. Share the capacity, material and quantity for an accurate quotation." },

  // Agriculture: Drip Irrigation
  { slug: "drip-lateral-pipes", name: "Drip Lateral Pipes", category: "drip-irrigation",
    summary: "Lateral pipes for drip irrigation systems.",
    description: "Drip lateral pipes that carry water along crop rows in a drip irrigation system. Share the pipe size, length and quantity for an accurate quotation." },
  { slug: "drippers-emitters", name: "Drippers / Emitters", category: "drip-irrigation",
    summary: "Drippers and emitters for uniform water supply to each plant.",
    description: "Drippers and emitters that deliver water directly to the root zone of each plant. Share the flow rate and quantity for an accurate quotation." },
  { slug: "drip-filters", name: "Drip Filters", category: "drip-irrigation", options: [["Type", "Screen, Disc"]],
    summary: "Screen and disc filters for drip irrigation.",
    description: "Screen and disc filters that keep drip irrigation lines and emitters free of debris. Share the filter type, size and flow rate for an accurate quotation." },
  { slug: "drip-valves-fittings", name: "Drip Valves & Fittings", category: "drip-irrigation",
    summary: "Valves and fittings for drip irrigation lines.",
    description: "Valves, connectors and fittings for drip irrigation lines. Share the sizes and quantities for an accurate quotation." },
  { slug: "drip-irrigation-kits", name: "Complete Drip Irrigation Kits", category: "drip-irrigation", featured: true,
    summary: "Complete drip irrigation kits for your field.",
    description: "Complete drip irrigation kits with lateral pipes, emitters, filters, valves and fittings. Share the crop, field area and water source for an accurate quotation." },

  // Agriculture: Water Sprinklers & Accessories
  { slug: "impact-sprinklers", name: "Impact Sprinklers", category: "sprinklers", featured: true,
    summary: "Impact sprinklers for uniform water distribution over large areas.",
    description: "Impact sprinklers for uniform water distribution across fields and large areas. Share the coverage area, connection size and quantity for an accurate quotation." },
  { slug: "rotary-sprinklers", name: "Rotary Sprinklers", category: "sprinklers",
    summary: "Rotary sprinklers for even coverage of crops.",
    description: "Rotary sprinklers for even coverage of crops. Share the coverage area, connection size and quantity for an accurate quotation." },
  { slug: "mini-sprinklers", name: "Mini Sprinklers", category: "sprinklers",
    summary: "Mini sprinklers for nurseries, gardens and close-spaced crops.",
    description: "Mini sprinklers for nurseries, gardens and close-spaced crops. Share the coverage area, connection size and quantity for an accurate quotation." },
  { slug: "sprinkler-stands", name: "Sprinkler Stands", category: "sprinklers",
    summary: "Stands for mounting sprinklers above the crop.",
    description: "Sprinkler stands for mounting sprinklers at the right height above the crop. Share the height and quantity for an accurate quotation." },
  { slug: "sprinkler-systems", name: "Sprinkler Pipes, Fittings & Accessories", category: "sprinklers",
    summary: "PVC pipes, fittings and accessories for sprinkler systems.",
    description: "PVC pipes, fittings and accessories to complete a sprinkler irrigation system. Share the field area, pipe sizes and quantities for an accurate quotation." },

  // Agriculture: Mulch Films
  { slug: "black-mulch-film", name: "Black Mulch Film", category: "mulch-films", options: [["Size", "Custom width and thickness"]],
    summary: "Black mulch film, in custom width and thickness.",
    description: "Black mulch film that controls weeds, retains moisture and improves soil health, available in custom width and thickness. Share the width, thickness and roll length for an accurate quotation." },
  { slug: "silver-black-mulch-film", name: "Silver Black Mulch Film", category: "mulch-films", options: [["Size", "Custom width and thickness"]],
    summary: "Silver black mulch film, in custom width and thickness.",
    description: "Silver black mulch film that controls weeds, retains moisture and improves soil health, available in custom width and thickness. Share the width, thickness and roll length for an accurate quotation." },

  // Agriculture: Pipes & Fittings
  { slug: "hdpe-pipes", name: "HDPE Pipes", category: "agri-pipes-fittings",
    summary: "HDPE pipes for agriculture water supply.",
    description: "HDPE pipes for agriculture water supply and irrigation lines. Share the diameter, pressure rating and length for an accurate quotation." },
  { slug: "pvc-pipes", name: "PVC Pipes", category: "agri-pipes-fittings",
    summary: "PVC pipes for agriculture water supply.",
    description: "PVC pipes for agriculture water supply and irrigation lines. Share the diameter, pressure rating and length for an accurate quotation." },
  { slug: "compression-fittings", name: "Compression Fittings", category: "agri-pipes-fittings",
    summary: "Compression fittings for HDPE and agriculture pipes.",
    description: "Compression fittings for leak-proof joints on HDPE and agriculture pipes. Share the pipe size, fitting type and quantity for an accurate quotation." },
  { slug: "elbow-tee-couplers", name: "Elbows, Tees & Couplers", category: "agri-pipes-fittings",
    summary: "Elbows, tees and couplers for agriculture pipelines.",
    description: "Elbows, tees and couplers for agriculture pipelines. Share the pipe size, fitting type and quantity for an accurate quotation." },

  // Agriculture: Sensors & Monitoring
  { slug: "soil-moisture-sensors", name: "Soil Moisture Sensors", category: "agri-sensors",
    summary: "Soil moisture sensors for smarter irrigation.",
    description: "Soil moisture sensors that give real-time data for smarter irrigation decisions. Share the crop, field area and quantity for an accurate quotation." },
  { slug: "temperature-humidity-sensors", name: "Temperature & Humidity Sensors", category: "agri-sensors",
    summary: "Temperature and humidity sensors for fields and greenhouses.",
    description: "Temperature and humidity sensors for fields, greenhouses and storage. Share the application and quantity for an accurate quotation." },
  { slug: "ph-ec-meters", name: "pH & EC Meters", category: "agri-sensors",
    summary: "pH and EC meters for soil and water testing.",
    description: "pH and EC meters for testing soil and irrigation water. Share the application and quantity for an accurate quotation." },
  { slug: "weather-monitoring-systems", name: "Weather Monitoring Systems", category: "agri-sensors",
    summary: "Weather monitoring systems for farms.",
    description: "Weather monitoring systems that record conditions on the farm for better crop management. Share the location and parameters to monitor for an accurate quotation." },
  { slug: "iot-monitoring-solutions", name: "IoT Based Monitoring Solutions", category: "agri-sensors",
    summary: "IoT based monitoring solutions for smart farming.",
    description: "IoT based monitoring solutions that bring field data together for smart farming. Share the farm size and what you want to monitor for an accurate quotation." },

  // Agriculture: Pumps & Motors
  { slug: "agriculture-submersible-pumps", name: "Submersible Pumps", category: "agri-pumps-motors",
    summary: "Submersible pumps for agriculture water supply.",
    description: "Submersible pumps for agriculture water supply from wells and tanks. Share the power, head, flow and water source for an accurate quotation." },
  { slug: "centrifugal-pumps", name: "Centrifugal Pumps", category: "agri-pumps-motors",
    summary: "Centrifugal pumps for irrigation.",
    description: "Centrifugal pumps for irrigation and water transfer. Share the power, head and flow for an accurate quotation." },
  { slug: "monoblock-pumps", name: "Monoblock Pumps", category: "agri-pumps-motors",
    summary: "Monoblock pumps for irrigation.",
    description: "Monoblock pumps for irrigation and water transfer. Share the power, head and flow for an accurate quotation." },
  { slug: "agriculture-motors", name: "Agriculture Motors (AC / DC)", category: "agri-pumps-motors", options: [["Type", "AC, DC"]],
    summary: "AC and DC motors for agriculture equipment.",
    description: "AC and DC motors for agriculture pumps and equipment. Share the power, voltage and application for an accurate quotation." },

  // Agriculture: Insect Killers & Pest Control
  { slug: "electric-insect-killers", name: "Electric Insect Killers", category: "pest-control",
    summary: "Electric insect killers to control insects.",
    description: "Electric insect killers that help control insects around crops, sheds and storage. Share the area to cover and quantity for an accurate quotation." },
  { slug: "uv-light-traps", name: "UV Light Traps", category: "pest-control",
    summary: "UV light traps for insect control.",
    description: "UV light traps that attract and trap insects. Share the area to cover and quantity for an accurate quotation." },
  { slug: "pest-control-sprayers", name: "Pest Control Sprayers", category: "pest-control",
    summary: "Sprayers for pest control.",
    description: "Sprayers for applying pest control treatments to crops. Share the type, tank capacity and quantity for an accurate quotation." },

  // Borewell Solutions
  { slug: "borewell-submersible-pumps", name: "Borewell Submersible Pumps", category: "borewell", featured: true,
    summary: "Submersible pumps for borewells.",
    description: "Borewell submersible pumps for drinking water, agriculture and industrial supply. Share the borewell size, depth, water level and required flow for an accurate quotation." },
  { slug: "submersible-pump-motors", name: "Submersible Pump Motors", category: "borewell",
    summary: "Motors for borewell submersible pumps.",
    description: "Motors for borewell submersible pumps. Share the power, voltage and borewell size for an accurate quotation." },
  { slug: "submersible-cables", name: "Pump Cables / Submersible Cables", category: "borewell",
    summary: "Submersible cables for borewell pumps.",
    description: "Pump cables and submersible cables for borewell pump installations. Share the core count, conductor size and length for an accurate quotation." },
  { slug: "borewell-pipes", name: "Borewell Pipes", category: "borewell", options: [["Material", "PVC, GI, HDPE, MS"]],
    summary: "PVC, GI, HDPE and MS pipes for borewells.",
    description: "Borewell pipes in PVC, GI, HDPE and MS. Share the material, diameter and length for an accurate quotation." },
  { slug: "borewell-camera", name: "Borewell Camera", category: "borewell", featured: true,
    summary: "Camera systems for borewell inspection.",
    description: "Borewell cameras for inspecting the inside of a borewell. Share the borewell depth and diameter for an accurate quotation." },
  { slug: "borewell-water-level-sensors", name: "Borewell Water Level Sensors", category: "borewell",
    summary: "Sensors for measuring borewell water levels.",
    description: "Borewell water level sensors for measuring the water level in a borewell. Share the borewell depth and quantity for an accurate quotation." },
  { slug: "borewell-drilling-equipment", name: "Borewell Drilling Equipment", category: "borewell",
    summary: "Drilling equipment for borewells.",
    description: "Borewell drilling equipment. Share the depth, diameter and ground conditions for an accurate quotation." },
];

// Logo tiles cropped from the company profile ("Our trusted brands"), in brochure order.
export const logoBrands = ["ABB", "Danfoss", "Siemens", "Parker", "Motovario", "Crompton", "Grundfos", "WEG", "L&T", "Emerson",
  "WIKA", "Schneider Electric", "Honeywell", "Festo", "SMC", "Phoenix Contact", "Bosch", "SKF", "Rexroth", "Yaskawa"];

// Everything else listed on the existing website.
export const otherBrands = ["Anchor", "Baldor", "Bharat Bijlee", "BHEL", "Bonfiglioli", "Brook Crompton", "Bussmann", "Calpeda", "CG Power", "Eaton",
  "Elecon", "Fluke", "Folicap", "Fuji Electric", "Gates", "GE", "Havells", "Hitachi", "Hydac", "Kawasaki", "KEI", "Kirloskar", "Krohne Marshall", "KSB",
  "Leeson", "Lubi", "Makita", "Marathon Electric", "Mitsuboshi", "Nidec", "NORD", "NSK", "Omron", "Optibelt", "P&F", "Panasonic", "Philips", "Rosemount",
  "Salzer", "Selec", "SEW-Eurodrive", "Shanti Gears", "TECO", "Timken", "Toshiba", "Urja", "Veehold", "Xylem"];

export const site = {
  name: "KuberKosh Industrial Solutions",
  url: "https://www.kuberkoshindustriesolutions.com",
  description: "Industrial components, agriculture equipment and borewell solutions: motors, valves, switchgear, cables, sprayers, drip irrigation, sprinklers, pumps and more. Request a quote from KuberKosh Industrial Solutions, Bengaluru.",
  phone: "+91 70222 85927",
  phoneHref: "tel:+917022285927",
  whatsapp: "917022285927",
  email: "info@kuberkoshindia.com",
  address: "Seventh Floor, Kirloskar Business Park, Hebbal Kempapura, Bengaluru 560024, Karnataka, India",
  // Set this to a Formspree / Web3Forms URL to send quote requests straight from the website.
  // While it is empty, the form hands the request to the visitor's email app or WhatsApp.
  formEndpoint: "",
};
