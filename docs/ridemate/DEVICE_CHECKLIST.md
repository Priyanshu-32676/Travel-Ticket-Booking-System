# Test with real phones

Everything so far was tested in a browser on a computer. The browser **pretends** to be a phone: the position is set by hand, no one drives, and no message comes from Google or Apple. This list is for two people with two real phones. It takes about 90 minutes.

## What was already tested, and how

| Part | In a browser on a computer | Needs real phones |
| --- | --- | --- |
| Sign-in, upload, review, booking, start code, end, rating | Yes, against a real database and storage (private copy) | Camera of the phone, real keyboard |
| Chat | Yes, two people at the same time, messages in under a second | Mobile network, change between Wi-Fi and mobile data |
| Live position | Yes, with positions set by hand | Real GPS, driving, tunnel, locked screen, battery |
| Browser notices | Yes, showing, replacing and tapping | Arrival on a real Android phone, iPhone, Edge and Firefox |
| E-mails | Yes, content, size, links and retry | Gmail and Outlook, spam folder |
| Payment | Yes, with a stand-in for Razorpay | Razorpay Sandbox with test keys |
| Screen reader | Automatic rules and keyboard only | TalkBack, VoiceOver |

## Before you start

- Tester A is the **driver**, tester B the **passenger**. A third person (or a computer) is the **reviewer**. Nobody can review their own papers or settle their own ride.
- Phones: at least one Android with Chrome. An iPhone for the second round if you have one.
- Use your own real papers only if you are happy to have them stored. Never use papers of other people.
- For step 14 and later: Razorpay **test** keys must be saved in Supabase (Edge Functions, Secrets) as `RIDEMATE_RAZORPAY_TEST_KEY_ID` and `RIDEMATE_RAZORPAY_TEST_KEY_SECRET`. The website cannot take a Sandbox payment without them.
- In **RideMate Admin > Settings**: mode **Sandbox**, payment **after the ride**, and add both accounts under **Testers**. Then switch payments on. Switch them off after the test.
- Enter today's petrol price in **RideMate Admin > Settings**, part "Fuel prices", or the highest amount per km is used.
- Stay in safe traffic. The driver does not touch the phone while driving. B reads and writes for both.

## The ride, step by step

Write the time and "yes" or "no" for each step. Take a screenshot of everything that looks wrong.

| No. | Who | Do this | This should happen |
| --- | --- | --- | --- |
| 1 | A | Open yaarido.in/ridemate, log in | Dashboard of RideMate |
| 2 | B | The same on the second phone | Dashboard of RideMate |
| 3 | A | Verification: photo, ID (Aadhaar only masked), licence, then vehicle with photos, RC, insurance, PUC. Use the camera | Each file shows "Waiting for a check" |
| 3b | Reviewer | Admin > RideMate Admin: open and approve each paper, the member and the vehicle. Approve B's photo and ID too | A and B get a notice for each decision |
| 4 | A | Offer a ride, start in 45 minutes, 5 to 10 km, 1 or 2 seats. Look at the suggested share | "Ride Published" |
| 5 | B | Find rides with the same route | The ride of A is in the list. The plate is not shown in full |
| 6 | B | Request a seat, accept the points | "Your request is sent", with the highest amount |
| 7 | A | Accept | B sees "Confirmed" and now the plate |
| 8 | both | Look at the notices (switched on in Notifications > settings) | Request, then confirmation, each once |
| 9 | both | Chat: three messages each way. B switches mobile data off for a minute and on again | Messages arrive at once. B sees "Reconnecting", then what was missed |
| 10 | A | "I am on the way", then "Share my location" | B sees the vehicle move on the map, and how old the position is |
| 10b | A | Lock the phone for two minutes, then unlock | B sees "Not live" after a minute, and "Live" again after unlocking |
| 11 | B | Share trip, make a link, send it to a family member by WhatsApp | It opens without an account. The map shows the vehicle from the arrival on. "Stop link" closes it |
| 12 | A, B | A: "I have arrived". B: "Show start code". A enters a wrong code once, then the right one | The wrong code is refused, the right one starts the ride |
| 13 | A | Drive. At the end "Complete ride" | Both see "Completed". B sees the final amount: not more than the highest amount of step 6 |
| 14 | B | "Pay now", in the Razorpay Sandbox choose **failure** | Told that the payment did not work. Booking stays unpaid |
| 15 | B | "Pay now" again, choose **success** | "Paid", receipt, e-mail. No real money moves |
| 16 | Reviewer | RideMate Admin > Payments | The ride is under "To pay", with share, fees and tax |
| 17 | Reviewer | Record a test payout with the UTR `SANDBOX0001` | A sees it under Payments and gets a notice. Recording it twice is refused |
| 18 | Reviewer | Second ride or booking: make a refund in the Razorpay **test** Dashboard | RideMate shows "Refunded" within 5 minutes, B gets a notice |
| 19 | both | Compare notices, e-mails and the list in Notifications | Nothing twice, nothing missing, every link opens the right page |
| 20 | both | Rate each other | The ratings appear after both have rated or the time is over |

Afterwards: switch payments off, and switch off the location permission if you do not want it.

## Installed app, weak network and security

| No. | Who | Do this | This should happen |
| --- | --- | --- | --- |
| 21 | both | Android Chrome: menu > Install app. iPhone Safari: Share > Add to Home Screen. Open from the icon | Opens without the address bar, still signed in or asks once |
| 22 | B | Flight mode, open the installed app | A plain page says that there is no connection |
| 23 | A | Slow network (mobile data in a cellar, or "2G only"): send a photo of a paper, then tap twice | One upload, clear progress, no second copy |
| 24 | B | Slow network: "Request a seat", tap several times | One request |
| 25 | A | Take the paper photo with the camera, upright and sideways. Also choose a HEIC picture on the iPhone | It is shown the right way round, or a clear message asks for JPG |
| 26 | Admin | Admin > Sign-in security: set up a real authenticator app, print the codes, sign out, sign in with the code | Asks for the code. A wrong code is refused |
| 27 | Admin | Sign in with one recovery code | Works once, a second time not |
| 28 | Admin | Sign in on a new phone | A notice about the new browser |
| 29 | B | Account > Download my data | A file with only the own data |
| 30 | B | Look at the map with a slow connection | Pieces of the map load, no grey page |
| 31 | B | Android test app: open it while signed in | Starts on the own first page, with Home, Rides, My trips and Profile at the bottom |
| 32 | B | Android app: press the icon long, choose each of the four ways | Opens find a ride, offer a ride, book a ticket and my trips |
| 33 | B | My trips: pull down from the top. Then the same in the booking form with text in it | The list loads again. The form keeps its text |
| 34 | B | Android app: a link to yaarido.in from WhatsApp | The signed app opens it by itself. The test app asks, or the browser opens |
| 35 | B | Android app: start a payment and close the payment window without paying | Back on the trip, nothing marked as paid |

## Notices on each device

Do this on each device you have: Android Chrome, Chrome on a computer, Edge, Firefox, iPhone (Safari, only after "Add to Home Screen").

1. Notifications > settings > switch on for this device. The browser asks. Allow.
2. **RideMate Admin > Communication > Send a test to me** (or let the other tester write in the chat). Close the website first.
3. The notice arrives with the right text. Tap it: the right page opens.
4. Switch it off. Send again: nothing arrives.
5. Block the permission in the settings of the browser and open the page: it says how to allow it again.
6. iPhone without the home screen: the page says that it must be added first.

## E-mails

Send one booking to a Gmail and one to an Outlook address. For each: inbox or spam? Is the layout complete, in dark mode too? Do the button and "Choose which e-mails you get" open the right page? If it lands in spam, the sender domain needs SPF and DKIM in Brevo.

## Screen reader

Android: TalkBack. iPhone: VoiceOver. Search a ride, request a seat, read the chat, and pay without looking at the screen. Write down every button that has no name and every message that is not read out.

## Limits that no test can remove

- **Location in the background.** A website sends the position only while its page is open and the screen is on. The page keeps the screen on where the browser allows it. If the driver opens another app, takes a call or locks the phone, sending stops, and the passenger sees "Not live". Only an app from the Play Store or App Store can send in the background. Do not promise it.
- A phone in a tunnel, a parking garage or a pocket gives a wrong or no position. The page shows how exact the phone thinks it is.
- The arrival time is worked out without traffic.
- Nobody at Yaarido watches trips. In danger people call 112.
