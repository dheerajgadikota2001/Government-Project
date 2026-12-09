"""Reader-facing names for the reservoirs APWRIMS serves: English cleaned only of the word
"reservoir"/"project" and obvious casing, Telugu written for a Telugu reader. The name as
APWRIMS serves it always travels with the item, so a reader can find it on the source."""

EN = {
    'Srisailam R': 'Srisailam', 'Ntr Jalasayam': 'NTR Jalasayam', 'Cum Bum Tank': 'Cumbum Tank',
    'Gorakkalu Balancing Reservior': 'Gorakallu Balancing', 'Sir Aurthur Cotton Barrage': 'Sir Arthur Cotton Barrage (Dowleswaram)',
    'Srinivasapuram  (Hnss)': 'Srinivasapuram (HNSS)', 'Andra': 'Andra', 'Pulichinthala': 'Pulichintala',
    'Thotapalli Regulator / Barrage': 'Thotapalli Barrage', 'Sileru (Guntawada)': 'Sileru (Guntawada)',
}
TE = {
    'Adavipalli': 'అడవిపల్లి', 'Andra': 'ఆండ్ర', 'Araniar': 'అరణియార్', 'Bhairavanithippa': 'భైరవానితిప్ప',
    'Bhupatipalem': 'భూపతిపాలెం', 'Brahmamsagar': 'బ్రహ్మంసాగర్', 'Buggavagu': 'బుగ్గవాగు', 'Cherlopalli': 'చెర్లోపల్లి',
    'Chitravati Balancing': 'చిత్రావతి బ్యాలెన్సింగ్', 'Cumbum Tank': 'కంభం చెరువు', 'Donkarayi': 'డొంకరాయి',
    'Gajuladinne': 'గాజులదిన్నె', 'Gandikota': 'గండికోట', 'Gollapalli': 'గొల్లపల్లి', 'Gonelavagu': 'గోనెలవాగు',
    'Gorakallu Balancing': 'గోరకల్లు బ్యాలెన్సింగ్', 'Gotta Barrage': 'గొట్టా బ్యారేజీ', 'Gundlakamma': 'గుండ్లకమ్మ',
    'Hiramandalam': 'హిరమండలం', 'Kalangi': 'కాళంగి', 'Kalyani Dam': 'కళ్యాణి డ్యాం', 'Kandaleru': 'కండలేరు',
    'Kanigiri': 'కనిగిరి', 'Konam': 'కోనాం', 'Kovvadakalva': 'కొవ్వాడకాల్వ', 'Krishnapuram': 'కృష్ణాపురం',
    'Maddigedda': 'మద్దిగెడ్డ', 'Madduvalasa': 'మడ్డువలస', 'Mehadrigadd': 'మేహాద్రిగెడ్డ', 'Mid Pennar': 'మిడ్ పెన్నార్',
    'Mopadu': 'మోపాడు', 'Muniyeru': 'మునియేరు', 'Musurimalli': 'ముసురుమిల్లి', 'Nagarjuna Sagar': 'నాగార్జున సాగర్',
    'NTR Jalasayam': 'ఎన్టీఆర్ జలాశయం', 'Paleru Bitragunta Anicut': 'పాలేరు బిట్రగుంట ఆనకట్ట', 'Pampa': 'పంపా',
    'Pathikonda': 'పత్తికొండ', 'Peddagedda': 'పెద్దగెడ్డ', 'Penna Ahobilam Balancing': 'పెన్నా అహోబిలం బ్యాలెన్సింగ్',
    'Prakasam Barrage': 'ప్రకాశం బ్యారేజీ', 'Pulichintala': 'పులిచింతల', 'Raiwada': 'రైవాడ', 'Rallapadu': 'రాళ్లపాడు',
    'Rama Thirtham': 'రామతీర్థం', 'Sileru (Guntawada)': 'సీలేరు (గుంటవాడ)', 'Sir Arthur Cotton Barrage (Dowleswaram)': 'సర్ ఆర్థర్ కాటన్ బ్యారేజీ (ధవళేశ్వరం)',
    'Somasila': 'సోమశిల', 'Srinivasapuram (HNSS)': 'శ్రీనివాసపురం (హెచ్ఎన్ఎస్ఎస్)', 'Srisailam': 'శ్రీశైలం',
    'Subbareddy Sagar': 'సుబ్బారెడ్డి సాగర్', 'Sunkesula Barrage': 'సుంకేసుల బ్యారేజీ', 'Tammileru': 'తమ్మిలేరు',
    'Tandava': 'తాండవ', 'Thatipudi': 'తాటిపూడి', 'Thotapalli Barrage': 'తోటపల్లి బ్యారేజీ', 'Upper Pennar': 'ఎగువ పెన్నార్',
    'Varaha': 'వరాహ', 'Veligallu': 'వెలిగల్లు', 'Velogodu Balancing': 'వెలుగోడు బ్యాలెన్సింగ్', 'Vengalraya Sagaram': 'వెంగళరాయ సాగరం',
    'Yeleru': 'ఏలేరు', 'Yerrakalva': 'ఎర్రకాల్వ',
    'Gambhiramgedda': 'గంభీరంగెడ్డ', 'Gogarbham': 'గోగర్భం', 'Gomukhi': 'గోముఖి', 'Papavinasanam': 'పాపవినాశనం',
    'Pula Subbaiah Veligonda': 'పూల సుబ్బయ్య వెలిగొండ',
}

# Dams that APWRIMS files under an AP district but that stand in Odisha: joint Andhra Pradesh and
# Odisha projects on the Sileru and Machkund rivers. APWRIMS began serving them under Alluri
# Sitharama Raju in November 2026. A district paper that says "our reservoirs" leaves them out;
# the water page, which shows APWRIMS's list as served, keeps them.
NOT_IN_AP = {
    'Balemala': 'Balimela dam, in Odisha (Sileru river, a joint Andhra Pradesh and Odisha project)',
    'Jalaput': 'Jalaput dam, in Odisha (Machkund river, a joint Andhra Pradesh and Odisha project)',
}
