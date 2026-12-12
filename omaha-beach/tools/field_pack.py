"""Canvas haversack and shoulder harness in the figure's rest pose."""


def pack(ring, box):
    chest = "Chest"
    canvas, flap, edging = 0x686647, 0x787451, 0x8B845E
    web, shadow, metal = 0x968B65, 0x494832, 0x393A30

    # A compressed base and a broad flap over the bulging main compartment.
    box(chest, shadow, (0, .63, 4.74), (1.23, .56, 1.26), .12)
    box(chest, canvas, (0, .74, 4.75), (1.29, .58, 1.19), .11)
    box(chest, flap, (0, .79, 5.12), (1.33, .62, .48), .085)
    box(chest, edging, (0, 1.094, 4.971), (1.17, .022, .033), 0)

    # Mess pouch with a folded lid, pull tab and dark press stud.
    box(chest, 0x605D41, (.015, 1.045, 4.562), (.61, .23, .56), .074)
    box(chest, flap, (.015, 1.098, 4.711), (.64, .18, .245), .045)
    box(chest, web, (.015, 1.192, 4.59), (.123, .028, .20), .012)
    box(chest, metal, (.015, 1.213, 4.55), (.057, .019, .054), .008)

    # Blanket roll above the lid. Each end shows a recessed folded edge.
    box(chest, 0x53563E, (0, .785, 5.485), (1.58, .46, .41), .147)
    for side in (-1, 1):
        x = side * .434
        box(chest, shadow, (side * .793, .785, 5.485), (.023, .203, .16), .01)
        box(chest, 0x666747, (side * .808, .785, 5.49), (.013, .13, .082), 0)

        # Follow the blanket, flap and bag contours down to each cinch.
        ring(chest, web, [
            (4.187, x, .936, .054, .024),
            (4.26, x, 1.025, .065, .029),
            (4.81, x, 1.032, .065, .029),
            (4.93, x, 1.095, .066, .03),
            (5.279, x, 1.099, .066, .03),
            (5.36, x, .997, .066, .034),
            (5.561, x, 1.013, .066, .03),
            (5.685, x, .886, .063, .032),
        ], n=8)
        box(chest, web, (x, .774, 5.69), (.123, .269, .035), .014)
        box(chest, metal, (x, 1.061, 4.733), (.174, .052, .168), .019)
        box(chest, web, (x, 1.091, 4.705), (.103, .023, .141), 0)
        box(chest, 0x777665, (x, 1.11, 4.742), (.153, .018, .029), 0)

        # Webbing widens at the shoulder and narrows below the adjuster.
        ring(chest, web, [
            (3.99, side * .348, -.406, .072, .033),
            (4.45, side * .412, -.446, .077, .039),
            (4.85, side * .477, -.468, .084, .042),
            (5.11, side * .511, -.456, .119, .047),
            (5.424, side * .531, -.397, .125, .064),
            (5.613, side * .522, -.275, .128, .095),
            (5.705, side * .497, -.125, .117, .132),
        ], n=8)
        box(chest, web, (side * .494, .06, 5.684), (.208, .455, .088), .04)
        ring(chest, web, [
            (5.223, x, .52, .108, .068),
            (5.53, side * .484, .382, .111, .073),
            (5.701, side * .495, .214, .114, .071),
        ], n=8)
        box(chest, metal, (side * .48, -.506, 4.873), (.202, .051, .183), .02)
        box(chest, edging, (side * .48, -.537, 4.844), (.13, .021, .148), 0)
        box(chest, 0x777665, (side * .48, -.553, 4.891), (.173, .019, .026), 0)
