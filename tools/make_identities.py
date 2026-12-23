"""Writes identities.json: who each building is, what its walls are made of, and how we know.

Facts only. MAP is the college's own interactive map (labels and oblique drawing, viewed December
2026), PROP the college property list, LOC the Library of Congress photographs; see docs/MAP_REPORT.md.
"""
import json
import os

MAP = 'https://map.williams.edu/?id=640'
PROP = 'https://facilities.williams.edu/planning-construction/properties/'
LOC = 'https://www.loc.gov/item/%s/'
B, S, C, K, G = 'brickWall', 'stoneWall', 'clapboard', 'concrete', 'glass'
m = f'college map drawing ({MAP})'

# OSM way: (name, address evidence or None, wall, wall evidence or None = assumed)
R = {
 '214111337': ("'62 Center for Theatre and Dance", 'OSM address 1000 Main St', K, m + ': pale masonry with glass, two brown stage towers'),
 '214111345': ('ABC House', None, C, None), '214111686': ('Agard House', '96 South St', B, m + ': dark red-brown walls'),
 '214111583': ('Bascom House', '33 Stetson Ct', B, m), '214110741': ('Bernhard Music Center', '54 Chapin Hall Dr', B, m),
 '214111656': ('Brinsmade House', None, C, None), '214111379': ('Brooks House', '983 Main St', C, m + ': white walls'),
 '214111531': ('Bryant House', '1020 Main St', B, m), '214111537': ('Carter House', '36 North St', B, m),
 '214111432': ('Gladden House', '44 North St', B, m), '214111593': ('Mark Hopkins House', '32 North St', B, m),
 '214111443': ('Greylock Hall', '41 Whitman St', B, m), '214111730': ('Center for Development Economics', '1065 Main St', C, m + ': pale walls'),
 '214111430': ('Chadbourne House', '42 Stetson Ct', C, m), '843340559': ('Chandler Athletic Center', '34 Spring St', B, m),
 '214110791': ('Chapin Hall', '62 Chapin Hall Dr', B, m), '214111192': ('Clark Hall', '947 Main St', B, m + ': brick with a green roof; the stone Clark Hall in the c. 1900 photograph is gone'),
 '214111153': ('Class of 1937 House', '51 Park St', B, m), '740439321': ('Class of 1966 Environmental Center', '41 Mission Park Dr', C, None),
 '214110373': ('Cole Field House', None, B, None), '214110454': ('Currier Hall', '14 Driscoll Hall Dr', B, m),
 '214110392': ('Dodd Annex', '68 Mission Park Dr', C, None), '214110450': ('Dodd House', '64 Mission Park Dr', C, m + ': cream walls'),
 '214110504': ('Driscoll Dining Hall', '49 Driscoll Hall Dr', B, m), '214111220': ('Droppers House', '15 Park St', C, m),
 '214110540': ('East College', '10 Lawrence Hall Dr', B, m), '1073455841': ('Facilities Barn', None, C, None),
 '214110595': ('Facilities Service Building', '60 Latham St', B, m), '214110567': ('Heating Plant', '50 Heating Plant Dr', B, m),
 '214110537': ('Faculty Art Studios', '54 Heating Plant Dr', B, m), '214111229': ('Faculty House and Alumni Center', None, B, m + '; OSM calls this footprint Saint John\'s Episcopal Church, which the college labels do not'),
 '214110555': ('Fayerweather Hall', '28 Lawrence Hall Dr', B, m), '1073446338': ('Fellows Hall', None, C, m + ': dark walls'),
 '214110807': ('First Congregational Church', '906 Main St', C, m + ': white walls and steeple'), '214110473': ('Fitch House', '30 Driscoll Hall Dr', B, m),
 '1073446355': ('Garfield House', '45 South St', C, 'https://www.iberkshires.com/story/60723/: yellow three-storey house, 2019'),
 '214110684': ('Goodrich Hall', '863 Main St', S, 'college architecture list: local dolomite, 1859'), '214110526': ('Goodrich House', '65 Mission Park Dr', C, None),
 '214110482': ('Griffin Hall', '844 Main St', B, LOC % '2019690366' + ' (background): red brick, white and gold cupola'),
 '214110696': ('Hollander Hall', '85 Mission Park Dr', B, m), '214110692': ('Hopkins Hall', '880 Main St', B, LOC % '2019690369' + ': orange-red brick over a pale stone base, dark hipped roof with corner turrets'),
 '214110500': ('Hopkins Observatory', '829 Main St', S, None), '843322230': ('Hopper Science Center', None, S, 'https://www.payette.com/project/hopper-science-center/ and ' + m + ': grey stone'),
 '842953684': ('Horn Hall', '64 Stetson Ct', C, m + ': white and grey walls'), '214110490': ('Hubbell House', '72 Mission Park Dr', C, m),
 '214110928': ('Human Resources / B&L Building', '100 Spring St', B, m), '214110474': ('Hunt Tennis Center', '66 Lynde Ln', C, None),
 '214111072': ('Jenness House', '10 Morley Dr', C, m), '214110942': ('Jesup Hall', '22 Lab Campus Dr', B, LOC % '2016799591' + ' and the college self-guided tour: yellow-painted brick'),
 '214111444': ('Jewish Religious Center', '24 Stetson Ct', C, m), '214111623': ('Johnson House', None, C, None), '214111373': ('Lambert House', '80 Hoxsey St', C, None),
 '1026014847': ('Lansing Chapman Rink', '76 Latham St', B, m + ': barrel roof'),
 '843340560': ('Lasell Gymnasium and Simon Squash Center', '22 Spring St', S, LOC % '2019690367' + ': grey rock-faced stone, slate roof, red domed clock tower'),
 '214110675': ('Lawrence Hall (Williams College Museum of Art)', '15 Lawrence Hall Dr', B, m), '214110694': ('Lehman Hall', '94 Chapin Hall Dr', B, m),
 '214110388': ('Mason House', None, C, m), '214111167': ('Mears House', '75 Park St', B, m), '214111190': ('Mears West', '23 Whitman St', C, None),
 '214111395': ('Milham House', '53 Hoxsey St', C, None), '1073446341': ('Miller House', '54 South St', C, m), '214110776': ('Mission Park', None, K, None),
 '214110800': ('Morgan Hall', '7 Spring St', S, LOC % '2016804015' + ': pale rock-faced stone, shaped gables'),
 '214111200': ('Morley Science Labs, Schow Science Library and Thompson Labs', None, B, LOC % '2016802616' + ' and ' + m),
 '214111368': ('Oakley Center', None, C, None), '214110965': ('Paresky Student Center', '39 Chapin Hall Dr', B, m + ' and https://ennead.com/work/williams/: brick and cast stone'),
 '214110533': ('Parsons House', '82 Mission Park Dr', C, None), '214111577': ('Perry House', '1017 Main St', C, m + ': pale yellow walls'),
 '214110525': ('Poker Flats', '45 Stetson Rd', C, None), '214111018': ("President's House", '936 Main St', C, LOC % 'ma0116' + ': white clapboard, two storeys, low hipped roof with balustrade'),
 '214110511': ('Prospect House', '59 Driscoll Hall Dr', B, m), '214111011': ('Sage Hall', '71 Chapin Hall Dr', B, m), '214110967': ('Williams Hall', '93 Chapin Hall Dr', B, m),
 '214110547': ('Sawyer Library and Stetson Hall', '26 Hopkins Hall Dr', B, m), '214110693': ('Schapiro Hall', '24 Hopkins Hall Dr', B, m),
 '1073446346': ('Sears House', '25 Whitman St', C, None), '214110510': ('Sewall House', '49 Mission Park Dr', C, None),
 '214110783': ('Smith-Rudnick Building', '18 Spring St', C, m + '; OSM calls this footprint Tasha Yoga'), '214110180': ('Southworth Schoolhouse', None, B, m),
 '214111362': ('Spencer House', '973 Main St', B, m), '214110355': ('Spencer Studio Art Building', '33 Driscoll Hall Dr', K, None),
 '214110381': ("St. Patrick's Catholic Church", None, B, m), '214111342': ('Susan B. Hopkins House', None, B, m), '214111372': ('Pond House for Wellbeing', None, C, m),
 '214110722': ('Thompson Hall', None, C, None), '214111575': ('Thompson Health Center', '105 The Knolls', C, m),
 '214110565': ('Thompson Memorial Chapel', '860 Main St', S, LOC % '2019690366' + ': tan and grey stone, tall square tower with four pinnacles'),
 '214111107': ('Tyler House and Tyler Annex', '183-185 Park St', C, None), '214111158': ('Vogt House', '63 Park St', C, m),
 '843322229': ('Wachenheim Science Center', '18 Hoxsey St', B, m + ' and https://www.structuremag.org/article/the-wachenheim-science-center/: brick and stone, three storeys'),
 '214111073': ('Chandler House (26 Walden St)', '26 Walden St', C, None), '214111042': ('West College', '931 Main St', B, m + ': brick, green roof'),
 '214111429': ('Weston Hall', '995 Main St', B, m), '720593295': ('Weston Team Center', '75 Meacham St', B, None),
 '214111369': ("Williams Children's Center", '44 Whitman St', C, None), '842953688': ('Williams Inn', '101 Spring St', C, m + ': white walls, one brick wing'),
 '214111363': ('WOC Bouldering Barn', None, C, None), '214111228': ('Woodbridge House', '17 Park St', C, m), '214111672': ('Wood House', '1039 Main St', B, m),
 '29197890': ('Parking Garage and Chilled Water Plant', '45 Whitman St', B, m + ' and https://facilities.williams.edu/properties/parking-garage/'),
 '214110982': ('Rice House (Davis Center)', '30 Morley Dr', C, m), '842953686': ('Williams Bookstore', '81 Spring St', B, 'https://archello.com/project/williams-college-bookstore'),
 '214110838': ('The Log', '78 Spring St', C, 'https://today.williams.edu/stories/come-back-to-the-log/'),
 '214111202': ('35-41 Park Street', 'OSM address', C, None),
}
# Buildings OSM does not have, or has wrongly. The outline comes from the state's 2025 building layer.
MASSGIS = {
 'mrc': dict(at=[-73.200264, 42.717304], name='Multipurpose Recreation Center', wall=K, wallEvidence=None),
 'davis': dict(at=[-73.205093, 42.710812], name='Davis Center', wall=C, replaces=['214110987'],
               wallEvidence='https://www.architecturalrecord.com/articles/17213: charred wood cladding, folded roof'),
 'wcma-new': dict(at=[-73.21051, 42.71479], name='New Williams College Museum of Art (under construction)', wall=C, wallEvidence=None),
}
NOTES = {'214110987': 'Hardy House was demolished for the Davis Center (https://www.iberkshires.com/story/64363/).',
         '1026014848': 'Towne Field House was demolished (https://www.iberkshires.com/story/73339/).'}

out = {'buildings': {k: {'name': n, 'nameEvidence': f'college map label ({MAP})' + (f'; address {a} ({PROP})' if a else ''), 'wall': w, 'wallEvidence': e} for k, (n, a, w, e) in R.items()},
       'massgis': MASSGIS, 'removed': NOTES}
for k in ('29197890', '842953686', '214110838'):
    out['buildings'][k]['nameEvidence'] = f'college property list by address ({PROP})'
out['buildings']['214111202']['nameEvidence'] = 'address only; not identified'
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'identities.json'), 'w'), indent=1)
print(len(R))
