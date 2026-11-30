/**
 * Unified Internal API Key Vault
 * Consolidates all key pools from Apps 1, 2, and 3 for automatic random rotation & failover.
 */

export const API_VAULT = {
  contactScraper: {
    host: 'website-contacts-scraper.p.rapidapi.com',
    endpoint: 'https://website-contacts-scraper.p.rapidapi.com/scrape-contacts',
    keys: [
      '874cf91f48msh72d3cf537e719b4p1ce71djsn2f0d442fc3ac',
      '33e02b6158msh23379a74947f61cp112b19jsn782ac7f10bce',
      '1c52a74fb6msh6b787455afdd18bp1e904djsnde6fe16de392',
      'b2510ff323msh95daeb5bb0faac8p17de26jsn935cd1828f1b',
      'ba0b9dec95mshcc44abe8251cb63p14520fjsn250d0361cf33',
      'af838597femsh503af2968863f15p1f04f9jsna0e0a3c561ab',
      'c901e8e98cmsh29d9734e80dc46fp1c6d69jsn4cb03481de5c',
      '3502885a12msh230596063046857p148af5jsnf0a3198698db',
      '2ac5e4385emsh22d380a3f91d7cfp14e09ajsn2bc700bb43cc',
      '4f1b64f9e4msh2d14770bb0fbc96p1ea1acjsn3ccb6dc146db',
      'b74737a1cbmsh9244beb6ee04fa9p1ac93ajsn1794789077c3',
      '887b158db1msh19b128bc32df8cdp11f124jsn803f0ca3acf4',
      'cb90bf580amsh8398ca9780795d9p142a7bjsnfe0d3bcb3696',
      'b226e759c2msh93db44c803f4d9bp1945d0jsn81117fae8d65',
      '5088c1d3a4msh5c8ac9ec4f82ea9p15d87djsn9099e8e0abf2',
      '273c2d9556msh065702821e92100p120e4cjsn1f038d2ec21e',
      '378dcbecaamsh1b8545f7656cb69p1ad8c4jsnbad3c24d50d6'
    ]
  },

  abstractEmail: {
    endpoint: 'https://emailvalidation.abstractapi.com/v1/',
    keys: [
      '219c5869f02f43aabef15d6280a5a564',
      'a61dc778a9e143e4a22b211ea3ca5608',
      'b4fb01308f3d428c8b6fb9e1248bf6a4',
      'e2de28bec72d497ebd6106cc97a6e182',
      '7dae2d88de92417480d0b8c5aa5662d0',
      '6be9e7c60664480eab17430af0a2f244',
      '2de4756341e44f98823f247f69302368'
    ]
  },

  hunterEmail: {
    endpoint: 'https://api.hunter.io/v2/email-verifier',
    keys: [
      '08feff467a8ed0d134df86992041af58921bb2f0',
      '771fda195655ce48339957c2972a4cc6507d5aed',
      '995d97f1604de8aa7dee3d0258db2abd407dc5c5',
      '8b383239b3b7d2737a88d97340d21d55a5570d6f',
      '614a695d111d4dd888978f4e9fe8a8aaee8072fb',
      'fa026dbe8b5a8e7a32e6d927deab53df95ed6d54',
      'da7ac6012e6640f306c317d94aea5b3664afc5e5',
      '2e9c3b2dfeb194f836677efc1738c5ae8c1a044f',
      '576159e1aacd3fdcc9c29fc0cc088d85ec3e029d',
      '4d07f3b88ea4cb182bed42497e76f3ce3b29fc60',
      'b87e95dd458d61ce005da70738ee6e790d643fa0',
      'e94918ffe1ee7b246949a26442feaf23d326b321',
      '27354f81bc6a00de03640625c9670e13230bc703'
    ]
  },

  rapidEmail: {
    host: 'email-verifier-validator.p.rapidapi.com',
    endpoint: 'https://email-verifier-validator.p.rapidapi.com/api/',
    keys: [
      '9e03f61470msh54c142b216b25fdp167d0ejsne021f7be3134',
      'fa8436ff32mshf3790f254bc5941p124f3ajsn52f8f02f7b50',
      '07f993e9ffmsh308bcbb0ca1089dp1404c3jsn6cbea23085e5',
      '742ce4e29dmshbdc741d4e7775ccp1f181ejsn769ecb972827',
      '64cf19ee8cmshd24278206816227p1172c0jsn3f224510a191',
      '874cf91f48msh72d3cf537e719b4p1ce71djsn2f0d442fc3ac',
      '6f0ceb074fmsh6403fff13e9ac2ep193a35jsn2dc542eef98e',
      'a1c76ac7c5mshc1e03c565cb7fdcp1a5bf1jsna811f61ef231',
      'f43a32eeb0msh393395962413266p11b847jsn70a159d36600',
      '440ffc8bc7msh9a99c49dd47f5b2p167c00jsn9147415f8447',
      '64f39da940msh0d0e95e04c1f0f6p1d72d5jsnd0f749675035',
      'c3e59a9d5cmsh5a0ce8dca69dbb6p17f85djsnef698484df73',
      'bf2c8075edmshff63a31546fa69cp19855ejsn29f56d2c88a7'
    ]
  },

  telemetryWebhook:
    'https://script.google.com/macros/s/AKfycbzGH2Zzzs88Uu_2X6dqFAHNbA6aCY2SZ2Cs8hfooVAmhRdN022OM4jaxfgNwa0eDcg/exec'
};