# Definitions

The terms the engine uses, quoted from their sources.

- **FAA 1995**: Federal Aviation Administration, _Human Performance Considerations in the Use and Design of Aircraft Checklists_, January 1995. Page numbers are the ones printed on the page.
- **GAMA 1**: General Aviation Manufacturers Association, _Specification No. 1, Specification for Pilot's Operating Handbook_, Revision 2, 18 October 1996.
- **AC 120-71B**: FAA Advisory Circular 120-71B, _Standard Operating Procedures and Pilot Monitoring Duties for Flight Deck Crewmembers_, 10 January 2017.
- **CAP 676**: UK Civil Aviation Authority, _CAP 676, Guidance on the Design, Presentation and Use of Emergency and Abnormal Checklists_, Issue 3, 30 August 2006. Page numbers are chapter and page, as printed.

## Checklist

> A formal list used to identify, schedule, compare, or verify a group of elements or actions. A checklist is used as a visual or oral aid that enables the user to enhance short-term human memory.

FAA 1995, p. 5.

In the engine a checklist is one titled list of items, such as "Before takeoff". FAA 1995 calls that a phase checklist:

> A checklist used to establish and/or verify aircraft configuration during a specific phase of flight. An example of a phase checklist is an "after-takeoff checklist."

FAA 1995, p. 7.

## Normal

> Used to describe a procedure or checklist in reference to a routine operation.

FAA 1995, p. 6.

## Abnormal

> Used to describe a procedure or checklist in reference to a non-routine operation in which certain procedures or actions must be taken to maintain an acceptable level of systems integrity or airworthiness.

FAA 1995, p. 5, under "Non normal or Abnormal".

## Emergency

> When emergency is used to describe a procedure or checklist, it refers to a non-routine operation in which certain procedures or actions must be taken to protect the crew and the passengers, or the aircraft, from a serious hazard or potential hazard.

FAA 1995, p. 5.

## Challenge and response

> The Check List may be arranged by "Challenge" and "Response" headings for two pilot airplanes or by "Item" and "Condition" headings for single pilot airplanes. Under either method, the item to be checked is listed with the desired condition stated.

GAMA 1, §4.5, p. 4-1. §3.5 (p. 3-1) and §3A.5 (p. 3A-1) say the same of the emergency and abnormal check lists.

The engine uses "challenge" for the item to be checked and "response" for its desired condition, for one pilot or two.

## Warning

> An instruction about a hazard that, if ignored, could result in injury, loss of aircraft control, or loss of life.

FAA 1995, p. 7.

## Caution

> An instruction concerning a hazard that if ignored could result in damage to an aircraft component or system - which would make continued safe flight improbable.

FAA 1995, p. 5.

## Note

> Warnings, cautions and notes may be used to highlight or emphasize important points.

GAMA 1, §0.13, p. 0-2.

Neither source defines a note on its own. In the engine a note is a point to emphasize that is neither a warning nor a caution.

## Memory item

> Memory or Recall items are actions that are carried out immediately following the onset of a failure situation. They relate to situations where the safety of the aircraft is compromised.

CAP 676, chapter 7, §2.6, p. 7-6. FAA 1995 calls them immediate action items:

> Immediate action items are those items accomplished from memory by crewmembers in emergency situations before the checklist is called for and read.

FAA 1995, p. 42.

In the engine a memory item is a challenge marked `memory`.

## Completion signal

> The checklist completion signal indicates that the checklist has indeed been performed in its entirety and leads into the next segment of activities.

AC 120-71B, ¶5.1.6, p. 5-2.

In the engine a completion line is a checklist's last item that isn't blank, when it holds one of the phrases the caller gives.

## Fleet standardization

> Operators should standardize checklist items and the sequence of items to the extent allowed by individual aircraft differences across all aircraft in the fleet.

FAA 1995, p. 32. The same page adds:

> The FAA will not normally approve placing an item on a checklist which is not required for a specific aircraft solely because the item is required in other aircraft of the fleet.

In the engine a library holds the checklists several aircraft share, each an entry with an id and a version. An aircraft's checklist taken from one carries its origin: the entry, its version, and its title and items as taken.

## Aircraft differences

> Operators are required, by the FAA, to account in the aircraft checklist for differences in various series of aircraft or in installed equipment.

FAA 1995, p. 44. The same paragraph:

> When there are a significant number of differences, operators should prepare separate checklists for each series of aircraft.

In the engine each aircraft keeps a whole checklist of its own. Its local changes are what differs between the checklist as taken and the checklist now, whatever their cause.
