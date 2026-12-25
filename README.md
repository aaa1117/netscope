# NetScope – IPv4 Subnet Calculator

**IPv4 Subnet Intelligence.** NetScope is a browser-based IPv4 subnet calculator with a network-operations style dashboard. Enter an address, choose a CIDR prefix, and it works out the subnet's address range, masks and capacity. Everything runs locally: there is no backend, no database and no external API.

## Features

- IPv4 address input with a CIDR prefix selector from `/1` to `/32`, plus − / + step buttons
- Network address, broadcast address, first and last usable IP
- Subnet mask and wildcard mask
- Total and usable address counts
- Correct handling of `/31` point-to-point links and `/32` host routes
- Binary breakdown by octet, with place values, network and host bits, and the prefix boundary
- Network address and usable host count highlighted as headline results
- Copy button for every calculated value
- Example presets and a Reset button
- Clear validation messages that explain how to fix the input
- Accepts CIDR notation typed into the address field (`10.0.0.1/8`)
- Responsive layout for desktop, tablet and phone
- Keyboard accessible, with screen reader announcements and reduced-motion support

## Technologies

- HTML5
- CSS3 (Grid, Flexbox, custom properties)
- Vanilla JavaScript

No frameworks, libraries, web fonts or build step.

## How to run

Download the project and open `index.html` in a modern browser.

To serve it locally instead, run this in the project folder:

```bash
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

## Project structure

```
netscope/
├── index.html   Page structure
├── style.css    Dashboard theme and responsive layout
├── script.js    Subnet math, input validation and UI logic
└── README.md
```

## How the calculations work

An IPv4 address is treated as an unsigned 32-bit number, so every result comes from bitwise arithmetic.

| Value           | Calculation                        |
| --------------- | ---------------------------------- |
| Subnet mask     | `prefix` one-bits followed by zeros |
| Wildcard mask   | `NOT mask`                         |
| Network address | `address AND mask`                 |
| Broadcast       | `network OR wildcard`              |
| First usable    | `network + 1`                      |
| Last usable     | `broadcast - 1`                    |
| Total addresses | `2 ^ (32 - prefix)`                |
| Usable hosts    | `total - 2`                        |

### Special cases

| Prefix | Total | Usable | Behavior                                                                  |
| ------ | ----- | ------ | ------------------------------------------------------------------------- |
| `/31`  | 2     | 2      | Both addresses are hosts and there is no broadcast address ([RFC 3021](https://www.rfc-editor.org/rfc/rfc3021)) |
| `/32`  | 1     | 1      | A single host: first and last usable are the address itself; no broadcast |

## Input rules

- Four whole numbers from 0 to 255, separated by dots
- Leading zeros such as `192.168.001.1` are rejected, because some tools read them as octal
- An optional `/1` to `/32` suffix, which overrides the prefix selector
- IPv6 addresses and port numbers are not accepted

## Example results

| Input              | Network         | Broadcast       | Usable range                    | Usable hosts |
| ------------------ | --------------- | --------------- | ------------------------------- | ------------ |
| `192.168.1.10/24`  | `192.168.1.0`   | `192.168.1.255` | `192.168.1.1 – 192.168.1.254`   | 254          |
| `10.45.12.200/16`  | `10.45.0.0`     | `10.45.255.255` | `10.45.0.1 – 10.45.255.254`     | 65,534       |
| `172.16.37.5/20`   | `172.16.32.0`   | `172.16.47.255` | `172.16.32.1 – 172.16.47.254`   | 4,094        |
| `192.168.100.6/30` | `192.168.100.4` | `192.168.100.7` | `192.168.100.5 – 192.168.100.6` | 2            |
| `10.0.0.1/31`      | `10.0.0.0`      | None            | `10.0.0.0 – 10.0.0.1`           | 2            |
| `203.0.113.42/32`  | `203.0.113.42`  | None            | `203.0.113.42`                  | 1            |

## Scope

NetScope performs subnet arithmetic only. It does not flag reserved, multicast or other special-purpose ranges, and it does not support IPv6 or `/0`.
